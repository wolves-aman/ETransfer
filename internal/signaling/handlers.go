package signaling

import (
	"time"

	"github.com/gofiber/fiber/v3"
	"go.uber.org/zap"
	"golang.org/x/crypto/bcrypt"

	"etransfer/internal/protocol"
	"etransfer/internal/room"
)

func (s *Server) createRoom(client *Client, session *Session, message map[string]any) error {
	if session.Room != nil {
		return protocol.NewError("ALREADY_IN_ROOM", "你已经在房间中")
	}
	roomID, err := protocol.NormalizeRoomID(protocol.StringField(message, "room_id"), s.cfg.MaxRoomIDLength)
	if err != nil {
		return err
	}
	if roomID == "" {
		roomID = protocol.RandomCode(6)
	}
	password, err := protocol.NormalizePassword(protocol.StringField(message, "password"))
	if err != nil {
		return err
	}
	name := protocol.NormalizeName(protocol.StringField(message, "name"))
	if name == "" {
		name = "发起方"
	}

	hash, _ := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	user := room.NewUser(name, false)
	created := &room.Room{
		ID:           roomID,
		MaxUsers:     2,
		CreatedAt:    time.Now().UnixMilli(),
		PasswordHash: hash,
		Users:        map[room.Conn]*room.User{client: user},
	}
	if password == "" {
		created.PasswordHash = nil
	}

	s.mu.Lock()
	if s.registry.Get(roomID) != nil {
		s.mu.Unlock()
		return protocol.NewError("ROOM_EXISTS", "房间已存在")
	}
	s.registry.Set(created)
	session.Room = created
	session.User = user
	s.mu.Unlock()
	s.recordRoomCreated()

	client.SendJSON(fiber.Map{
		"action": "CREATE_ROOM", "status": true,
		"room_id": created.ID, "self_id": user.ID, "self_name": user.Name,
		"peers": []any{}, "has_password": created.HasPassword(),
	})
	s.logger.Info("room_created",
		zap.String("room_id", created.ID),
		zap.String("user_id", user.ID),
	)
	return nil
}

func (s *Server) joinRoom(client *Client, session *Session, message map[string]any) error {
	if session.Room != nil {
		return protocol.NewError("ALREADY_IN_ROOM", "你已经在房间中")
	}
	roomID, err := protocol.NormalizeRoomID(protocol.StringField(message, "room_id"), s.cfg.MaxRoomIDLength)
	if err != nil || roomID == "" {
		return protocol.NewError("ROOM_ID_REQUIRED", "房间号不能为空")
	}
	password, err := protocol.NormalizePassword(protocol.StringField(message, "password"))
	if err != nil {
		return err
	}
	name := protocol.NormalizeName(protocol.StringField(message, "name"))
	if name == "" {
		name = "加入方"
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	current := s.registry.Get(roomID)
	if current == nil {
		return protocol.NewError("ROOM_NOT_FOUND", "房间不存在或已结束")
	}
	if len(current.Users) >= 2 {
		return protocol.NewError("ROOM_FULL", "房间已满，1 对 1 房间只能有两个人")
	}
	if current.HasPassword() && bcrypt.CompareHashAndPassword(current.PasswordHash, []byte(password)) != nil {
		if password == "" {
			return protocol.NewError("PASSWORD_REQUIRED", "该房间需要密码")
		}
		return protocol.NewError("WRONG_PASSWORD", "房间密码错误")
	}
	user := room.NewUser(name, false)
	current.Users[client] = user
	session.Room = current
	session.User = user

	client.SendJSON(fiber.Map{
		"action": "JOIN_ROOM", "status": true,
		"room_id": current.ID, "self_id": user.ID, "self_name": user.Name,
		"peers": current.PeerList(user.ID), "has_password": current.HasPassword(),
	})
	for other := range current.Users {
		if other != client {
			other.SendJSON(fiber.Map{"action": "PEER_JOINED", "peer": room.PublicUser(user)})
		}
	}
	s.logger.Info("room_joined",
		zap.String("room_id", current.ID),
		zap.String("user_id", user.ID),
		zap.Int("users", len(current.Users)),
	)
	return nil
}

func (s *Server) leaveLocked(client *Client, session *Session, reason string) {
	current := session.Room
	if current == nil || session.User == nil {
		return
	}
	user, _, _ := current.RemoveUser(client)
	if user == nil {
		return
	}
	s.closeRoomLocked(current, reason)
	s.registry.Delete(current.ID)
	session.Room = nil
	session.User = nil
	client.Close()
	s.logger.Info("room_left",
		zap.String("room_id", current.ID),
		zap.String("user_id", user.ID),
		zap.String("reason", reason),
	)
}

// detach is sent after the WebRTC data channel and encryption handshake are
// ready. The signaling room is no longer needed; do not notify the peer.
func (s *Server) detach(client *Client, session *Session) {
	s.mu.Lock()
	current := session.Room
	if current == nil || session.User == nil {
		s.mu.Unlock()
		client.SendJSON(fiber.Map{"action": "SIGNALING_DETACH", "status": true})
		return
	}
	user, _, remaining := current.RemoveUser(client)
	session.Room = nil
	session.User = nil
	if remaining == 0 {
		s.registry.Delete(current.ID)
	}
	s.mu.Unlock()

	client.SendJSON(fiber.Map{"action": "SIGNALING_DETACH", "status": true})
	if user != nil {
		s.logger.Info("signaling_detached",
			zap.String("room_id", current.ID),
			zap.String("user_id", user.ID),
		)
	}
}

func (s *Server) closeRoomLocked(current *room.Room, reason string) {
	for memberClient := range current.Users {
		memberClient.SendJSON(fiber.Map{
			"action": "ROOM_CLOSED", "status": false,
			"reason": reason, "msg": "会话已结束",
		})
		memberClient.Close()
		if session := s.sessions[memberClient]; session != nil {
			session.Room = nil
			session.User = nil
		}
	}
	s.logger.Info("room_closed",
		zap.String("room_id", current.ID),
		zap.String("reason", reason),
		zap.Int("users", len(current.Users)),
	)
}

func (s *Server) transfer(client *Client, session *Session, message map[string]any) error {
	if session.Room == nil || session.User == nil {
		return protocol.NewError("NOT_IN_ROOM", "尚未加入房间")
	}
	transferType := protocol.StringField(message, "type")
	if transferType != "offer" && transferType != "answer" && transferType != "candidate" {
		return protocol.NewError("INVALID_TRANSFER_TYPE", "不支持的传输类型")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	current := session.Room
	var target room.Conn
	for other := range current.Users {
		if other != client {
			target = other
			break
		}
	}
	if target == nil {
		return protocol.NewError("TARGET_NOT_FOUND", "对端尚未加入")
	}
	payload := fiber.Map{"action": "TRANSFER", "from": session.User.ID, "type": transferType}
	if transferType == "candidate" {
		payload["candidate"] = message["candidate"]
	} else {
		payload[transferType] = message[transferType]
	}
	target.SendJSON(payload)
	return nil
}

func (s *Server) broadcastLocked(current *room.Room, message fiber.Map, except room.Conn) {
	for member := range current.Users {
		if member == except {
			continue
		}
		member.SendJSON(message)
	}
}
