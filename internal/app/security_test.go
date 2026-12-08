package app

import (
	"testing"
	"time"
)

func TestIPRateLimiterWindow(t *testing.T) {
	limiter := newIPRateLimiter(2, time.Minute)
	if !limiter.allow("127.0.0.1") || !limiter.allow("127.0.0.1") {
		t.Fatal("expected first two requests to be allowed")
	}
	if limiter.allow("127.0.0.1") {
		t.Fatal("expected third request to be rejected")
	}
	if !limiter.allow("127.0.0.2") {
		t.Fatal("expected another IP to have its own window")
	}
}

func TestIsLoopback(t *testing.T) {
	for _, host := range []string{"localhost", "127.0.0.1", "::1", " LOCALHOST "} {
		if !isLoopback(host) {
			t.Fatalf("expected %q to be loopback", host)
		}
	}
	for _, host := range []string{"example.com", "10.0.0.1", ""} {
		if isLoopback(host) {
			t.Fatalf("expected %q not to be loopback", host)
		}
	}
}
