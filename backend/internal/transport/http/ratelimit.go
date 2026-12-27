package http

import (
	"sync"
	"time"
)

// ipRateLimiter applies a bounded per-IP token bucket to login traffic before
// password verification slots or database connections are acquired.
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

func newIPRateLimiter(burst, rate float64) *ipRateLimiter {
	return &ipRateLimiter{
		buckets: make(map[string]*tokenBucket),
		burst:   burst,
		rate:    rate,
		maxKeys: 4096,
		clock:   time.Now,
	}
}

func (l *ipRateLimiter) lookupLocked(ip string, now time.Time) *tokenBucket {
	if ip == "" {
		ip = "unknown"
	}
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
		entry = &tokenBucket{tokens: l.burst, lastSeen: now}
		l.buckets[ip] = entry
		return entry
	}
	elapsed := now.Sub(entry.lastSeen).Seconds()
	if elapsed > 0 {
		entry.tokens = min(l.burst, entry.tokens+elapsed*l.rate)
	}
	entry.lastSeen = now
	return entry
}

// allow atomically checks whether at least one token is available and consumes it.
func (l *ipRateLimiter) allow(ip string) bool {
	now := l.clock()
	l.mu.Lock()
	defer l.mu.Unlock()
	entry := l.lookupLocked(ip, now)
	if entry.tokens < 1 {
		return false
	}
	entry.tokens -= 1
	return true
}

// hasToken checks whether the IP currently has at least one token without consuming it.
func (l *ipRateLimiter) hasToken(ip string) bool {
	now := l.clock()
	l.mu.Lock()
	defer l.mu.Unlock()
	if ip == "" {
		ip = "unknown"
	}
	entry, ok := l.buckets[ip]
	if !ok {
		return true
	}
	elapsed := now.Sub(entry.lastSeen).Seconds()
	tokens := entry.tokens
	if elapsed > 0 {
		tokens = min(l.burst, tokens+elapsed*l.rate)
	}
	return tokens >= 1
}

// consume records a penalized event (such as a failed credential check) for the IP.
func (l *ipRateLimiter) consume(ip string) {
	now := l.clock()
	l.mu.Lock()
	defer l.mu.Unlock()
	entry := l.lookupLocked(ip, now)
	entry.tokens = max(0, entry.tokens-1)
}
