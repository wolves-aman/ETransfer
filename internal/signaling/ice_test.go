package signaling

import (
	"testing"
	"time"
)

func TestTurnCredential(t *testing.T) {
	username, credential := turnCredential("test-secret", 600, time.Unix(1700000000, 0))
	if username != "1700000600:etransfer" {
		t.Fatalf("unexpected username: %s", username)
	}
	if len(credential) != 28 {
		t.Fatalf("unexpected credential length: %d", len(credential))
	}
	again, againCredential := turnCredential("test-secret", 600, time.Unix(1700000000, 0))
	if again != username || againCredential != credential {
		t.Fatal("turn credential must be deterministic for the same expiry")
	}
}
