package app

import (
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gofiber/fiber/v3"
)

const contentSecurityPolicy = "default-src 'self'; " +
	"script-src 'self' 'unsafe-inline'; " +
	"style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data: blob:; " +
	"media-src 'self' blob:; " +
	"connect-src 'self' ws: wss:; " +
	"font-src 'self' data:; " +
	"worker-src 'self' blob:; " +
	"object-src 'none'; " +
	"base-uri 'self'; " +
	"form-action 'self'; " +
	"frame-ancestors 'none'"

func securityHeaders(c fiber.Ctx) error {
	c.Set("Content-Security-Policy", contentSecurityPolicy)
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("X-Frame-Options", "DENY")
	c.Set("Referrer-Policy", "no-referrer")
	c.Set("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()")
	c.Set("Cross-Origin-Opener-Policy", "same-origin")
	c.Set("Cross-Origin-Resource-Policy", "same-origin")
	c.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
	return c.Next()
}

func originAllowed(c fiber.Ctx, allowed []string) bool {
	origin := c.Get("Origin")
	if origin == "" {
		return true
	}
	for _, value := range allowed {
		if value == "*" || strings.EqualFold(strings.TrimSpace(value), origin) {
			return true
		}
	}
	if len(allowed) > 0 {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil {
		return false
	}
	requestHost := c.Get("Host")
	if strings.EqualFold(parsed.Host, requestHost) {
		return true
	}
	// Local frontend dev server (8080) talks to the Go API (9090).
	return isLoopback(parsed.Hostname()) && isLoopback(c.Hostname())
}

func isLoopback(host string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

type ipWindow struct {
	start time.Time
	count int
}

type ipRateLimiter struct {
	mu      sync.Mutex
	entries map[string]*ipWindow
	max     int
	window  time.Duration
}

func newIPRateLimiter(max int, window time.Duration) *ipRateLimiter {
	return &ipRateLimiter{entries: make(map[string]*ipWindow), max: max, window: window}
}

func (l *ipRateLimiter) allow(ip string) bool {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	entry := l.entries[ip]
	if entry == nil || now.Sub(entry.start) >= l.window {
		l.entries[ip] = &ipWindow{start: now, count: 1}
		return true
	}
	entry.count++
	return entry.count <= l.max
}

func (l *ipRateLimiter) sweep() {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()
	for ip, entry := range l.entries {
		if now.Sub(entry.start) >= l.window {
			delete(l.entries, ip)
		}
	}
}

func rateLimit(l *ipRateLimiter) fiber.Handler {
	return func(c fiber.Ctx) error {
		if l.allow(c.IP()) {
			return c.Next()
		}
		c.Set("Retry-After", "60")
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
			"error": "too many requests",
			"code":  "RATE_LIMITED",
		})
	}
}

func configureSecurity() {
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			apiLimiter.sweep()
			wsLimiter.sweep()
		}
	}()
}

var (
	apiLimiter = newIPRateLimiter(120, time.Minute)
	wsLimiter  = newIPRateLimiter(30, time.Minute)
)
