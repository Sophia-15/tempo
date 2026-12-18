package security

import (
	"sync"
	"time"

	"golang.org/x/time/rate"
)

type limiterEntry struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

// KeyedRateLimiter provides memory-bounded per-key token bucket rate limiting.
// Designed for low-RAM devices (e.g. Termux on Android) with automatic stale entry eviction.
type KeyedRateLimiter struct {
	mu         sync.Mutex
	entries    map[string]*limiterEntry
	r          rate.Limit
	burst      int
	ttl        time.Duration
	maxEntries int
	lastSweep  time.Time
}

// NewKeyedRateLimiter creates a limiter allowing r events/sec with burst capacity.
func NewKeyedRateLimiter(r rate.Limit, burst int, ttl time.Duration, maxEntries int) *KeyedRateLimiter {
	if ttl <= 0 {
		ttl = 10 * time.Minute
	}
	if maxEntries <= 0 {
		maxEntries = 4096
	}
	return &KeyedRateLimiter{
		entries:    make(map[string]*limiterEntry),
		r:          r,
		burst:      burst,
		ttl:        ttl,
		maxEntries: maxEntries,
		lastSweep:  time.Now(),
	}
}

// Allow reports whether an event for key may happen now.
func (l *KeyedRateLimiter) Allow(key string) bool {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()

	if now.Sub(l.lastSweep) > time.Minute || len(l.entries) >= l.maxEntries {
		l.sweepLocked(now)
	}

	e, ok := l.entries[key]
	if !ok {
		// Hard cap protection against IP-flood memory exhaustion.
		if len(l.entries) >= l.maxEntries {
			return false
		}
		e = &limiterEntry{limiter: rate.NewLimiter(l.r, l.burst), lastSeen: now}
		l.entries[key] = e
	} else {
		e.lastSeen = now
	}
	return e.limiter.AllowN(now, 1)
}

func (l *KeyedRateLimiter) sweepLocked(now time.Time) {
	for k, e := range l.entries {
		if now.Sub(e.lastSeen) > l.ttl {
			delete(l.entries, k)
		}
	}
	l.lastSweep = now
}
