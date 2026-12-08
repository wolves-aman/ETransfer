package protocol

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"math/big"
	"strings"
	"time"
)

const roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

type Error struct {
	Code string
	Msg  string
}

func (e *Error) Error() string { return e.Msg }

func NewError(code, msg string) *Error {
	return &Error{Code: code, Msg: msg}
}

func RandomHex(bytes int) string {
	raw := make([]byte, bytes)
	if _, err := rand.Read(raw); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(raw)
}

func RandomCode(length int) string {
	buf := make([]byte, length)
	for i := range buf {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(roomAlphabet))))
		buf[i] = roomAlphabet[n.Int64()]
	}
	return string(buf)
}

func NormalizeRoomID(value string, max int) (string, error) {
	value = strings.ToUpper(strings.TrimSpace(value))
	if value == "" {
		return "", nil
	}
	if len(value) < 4 || len(value) > max {
		return "", NewError("INVALID_ROOM_ID", "房间号长度无效")
	}
	for _, char := range value {
		if !(char >= 'A' && char <= 'Z') && !(char >= '0' && char <= '9') && char != '_' && char != '-' {
			return "", NewError("INVALID_ROOM_ID", "房间号只能包含字母、数字、_、-")
		}
	}
	return value, nil
}

func NormalizePassword(value string) (string, error) {
	if value == "" {
		return "", nil
	}
	if len(value) < 4 || len(value) > 64 {
		return "", NewError("INVALID_PASSWORD", "密码长度需为 4~64 位")
	}
	return value, nil
}

func NormalizeName(value string) string {
	value = strings.TrimSpace(value)
	runes := []rune(value)
	if len(runes) > 24 {
		runes = runes[:24]
	}
	return string(runes)
}

func StringField(message map[string]any, key string) string {
	value, _ := message[key].(string)
	return value
}
