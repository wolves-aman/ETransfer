package signaling

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"fmt"
	"time"

	"github.com/gofiber/fiber/v3"
)

type iceServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}

func (s *Server) ICE(c fiber.Ctx) error {
	c.Set("Cache-Control", "no-store")
	servers := make([]iceServer, 0, 2)
	if len(s.cfg.StunURLs) > 0 {
		servers = append(servers, iceServer{URLs: s.cfg.StunURLs})
	}
	if len(s.cfg.TurnURLs) > 0 && s.cfg.TurnSecret != "" {
		username, credential := turnCredential(s.cfg.TurnSecret, s.cfg.TurnTTL, time.Now())
		servers = append(servers, iceServer{
			URLs:       s.cfg.TurnURLs,
			Username:   username,
			Credential: credential,
		})
	}
	return c.JSON(fiber.Map{"iceServers": servers, "ttl": s.cfg.TurnTTL})
}

func turnCredential(secret string, ttl int, now time.Time) (string, string) {
	username := fmt.Sprintf("%d:etransfer", now.Add(time.Duration(ttl)*time.Second).Unix())
	mac := hmac.New(sha1.New, []byte(secret))
	mac.Write([]byte(username))
	return username, base64.StdEncoding.EncodeToString(mac.Sum(nil))
}
