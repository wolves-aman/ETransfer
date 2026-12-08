package room

import (
	"time"

	"etransfer/internal/protocol"
)

type Conn interface {
	SendJSON(v any)
	Close()
}

type User struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	JoinedAt int64  `json:"joined_at"`
}

type Room struct {
	ID           string
	PasswordHash []byte
	Users        map[Conn]*User
}

func (r *Room) HasPassword() bool {
	return len(r.PasswordHash) > 0
}

func (r *Room) PeerList(exceptID string) []map[string]any {
	peers := make([]map[string]any, 0, len(r.Users))
	for _, user := range r.Users {
		if user.ID != exceptID {
			peers = append(peers, PublicUser(user))
		}
	}
	return peers
}

// RemoveUser removes a connection from the room and returns the removed user
// together with the number of remaining members.
func (r *Room) RemoveUser(conn Conn) (*User, int) {
	user := r.Users[conn]
	if user == nil {
		return nil, len(r.Users)
	}
	delete(r.Users, conn)
	return user, len(r.Users)
}

func PublicUser(user *User) map[string]any {
	return map[string]any{
		"id": user.ID, "name": user.Name, "joined_at": user.JoinedAt,
	}
}

func NewUser(name string) *User {
	return &User{
		ID:       protocol.RandomHex(4),
		Name:     name,
		JoinedAt: time.Now().UnixMilli(),
	}
}
