package http

import (
	"sync"
	"time"
)

// ipRateLimiter applies a bounded per-IP token bucket to unauthenticated login
// traffic before password verification slots or database connections are acquired.
type ipRateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*tokenBucket
	burst   float64
	rate    float64 // tokens per second
	maxKeys int
	clock   func() time.Time
}

type tokenBucket struct {
	tokens   float64
	lastSeen time.Time
}

func newLoginRateLimiter() *ipRateLimiter {
	return &ipRateLimiter{
		buckets: make(map[string]*tokenBucket),
		burst:   30,
		rate:    0.5, // 30 requests per minute per source IP
		maxKeys: 4096,
		clock:   time.Now,
	}
}

func (l *ipRateLimiter) allow(ip string) bool {
	if ip == "" {
		ip = "unknown"
	}
	now := l.clock()
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.buckets) >= l.maxKeys {
		cutoff := now.Add(-10 * time.Minute)
		for key, entry := range l.buckets {
			if entry.lastSeen.Before(cutoff) {
				delete(l.buckets, key)
			}
		}
		if len(l.buckets) >= l.maxKeys {
			clear(l.buckets)
		}
	}
	entry, ok := l.buckets[ip]
	if !ok {
		l.buckets[ip] = &tokenBucket{tokens: l.burst - 1, lastSeen: now}
		return true
	}
	elapsed := now.Sub(entry.lastSeen).Seconds()
	if elapsed > 0 {
		entry.tokens = min(l.burst, entry.tokens+elapsed*l.rate)
	}
	entry.lastSeen = now
	if entry.tokens < 1 {
		return false
	}
	entry.tokens -= 1
	return true
}
