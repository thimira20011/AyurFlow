package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"ayurflow/backend/internal/audit"
	"ayurflow/backend/internal/config"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/argon2"
)

var (
	ErrCredentials = errors.New("invalid credentials")
	ErrSession     = errors.New("session required")
)

type Session struct {
	StaffID   string    `json:"staffId"`
	Roles     []string  `json:"roles"`
	CSRFToken string    `json:"csrfToken"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type Service struct {
	pool        *pgxpool.Pool
	policy      config.AuthPolicy
	clock       func() time.Time
	verifySlots chan struct{}
}

func NewService(pool *pgxpool.Pool, policy config.AuthPolicy) *Service {
	return &Service{
		pool:        pool,
		policy:      policy,
		clock:       time.Now,
		verifySlots: make(chan struct{}, 4),
	}
}

// Login checks identifier throttling, verifies Argon2id credentials outside any
// open database transaction, and issues an opaque hashed session on success.
// Both active and missing identifiers share bounded password work so login timing
// and throttling remain consistent without pinning database connections.
func (s *Service) Login(ctx context.Context, identifier, password, previousToken string) (Session, string, error) {
	identifier = strings.ToLower(strings.TrimSpace(identifier))
	if identifier == "" || len(identifier) > 64 || password == "" || len(password) > 1024 {
		return Session{}, "", ErrCredentials
	}
	select {
	case s.verifySlots <- struct{}{}:
		defer func() { <-s.verifySlots }()
	case <-ctx.Done():
		return Session{}, "", ctx.Err()
	}
	now := s.clock().UTC()
	key := sha256.Sum256([]byte(identifier))

	// Phase 1: short read transaction checks block state and fetches password hash,
	// then immediately releases the DB connection before CPU-bound Argon2id work.
	var staffID, passwordHash string
	var active, accountFound bool
	blocked, err := s.beginLoginCheck(ctx, key[:], identifier, now, &staffID, &passwordHash, &active, &accountFound)
	if err != nil {
		return Session{}, "", err
	}
	if blocked {
		return Session{}, "", ErrCredentials
	}

	// Phase 2: run Argon2id strictly outside any DB transaction / row lock.
	valid := false
	if accountFound {
		valid, err = VerifyPassword(password, passwordHash)
		if err != nil {
			valid = false
			burnPasswordWork(password)
		}
	} else {
		burnPasswordWork(password)
	}

	// Phase 3: short commit transaction re-verifies throttle & account status,
	// persists session or failure counter, and writes a transactional auth audit event.
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, "", err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `INSERT INTO auth_login_attempts(identifier_hash, failures, window_started_at)
		VALUES ($1, 0, $2) ON CONFLICT (identifier_hash) DO NOTHING`, key[:], s.clock().UTC())
	if err != nil {
		return Session{}, "", err
	}
	var failures int
	var windowStart time.Time
	var blockedUntil *time.Time
	err = tx.QueryRow(ctx, `SELECT failures, window_started_at, blocked_until
		FROM auth_login_attempts WHERE identifier_hash=$1 FOR UPDATE`, key[:]).Scan(&failures, &windowStart, &blockedUntil)
	if err != nil {
		return Session{}, "", err
	}
	now = s.clock().UTC()
	if blockedUntil != nil && now.Before(*blockedUntil) {
		return Session{}, "", ErrCredentials
	}
	if (blockedUntil != nil && !now.Before(*blockedUntil)) || !now.Before(windowStart.Add(s.policy.AttemptWindow)) {
		failures = 0
		windowStart = now
	}
	if active && valid && accountFound {
		// Account administration locks this row before revoking sessions. Recheck
		// after password work so disable cannot miss a newly issued valid session.
		err = tx.QueryRow(ctx, `SELECT active FROM staff_accounts WHERE id=$1 FOR SHARE`, staffID).Scan(&active)
		if errors.Is(err, pgx.ErrNoRows) {
			active = false
		} else if err != nil {
			return Session{}, "", err
		}
	}
	// Password verification and account locks can wait; never backdate a session.
	now = s.clock().UTC()
	if !accountFound || !active || !valid {
		failures++
		var nextBlock *time.Time
		if failures >= s.policy.AttemptLimit {
			until := now.Add(s.policy.BlockDuration)
			nextBlock = &until
		}
		_, err = tx.Exec(ctx, `UPDATE auth_login_attempts SET failures=$2,
			window_started_at=$3, blocked_until=$4 WHERE identifier_hash=$1`, key[:], failures, windowStart, nextBlock)
		if err != nil {
			return Session{}, "", err
		}
		if accountFound && staffID != "" {
			action := "auth.login_failed"
			if nextBlock != nil {
				action = "auth.login_blocked"
			}
			if err := audit.Write(ctx, tx, audit.Event{
				ActorID: staffID,
				Action:  action,
				Object:  audit.Object{Type: "staff", ID: staffID},
			}); err != nil {
				return Session{}, "", err
			}
		}
		if err = tx.Commit(ctx); err != nil {
			return Session{}, "", err
		}
		return Session{}, "", ErrCredentials
	}
	token, tokenHash, err := newSecret()
	if err != nil {
		return Session{}, "", err
	}
	csrf, csrfHash, err := newSecret()
	if err != nil {
		return Session{}, "", err
	}
	expires := now.Add(s.policy.AbsoluteTimeout)
	_, err = tx.Exec(ctx, `INSERT INTO staff_sessions
		(staff_id, token_hash, csrf_token_hash, created_at, last_seen_at, expires_at)
		VALUES ($1, $2, $3, $4, $4, $5)`, staffID, tokenHash[:], csrfHash[:], now, expires)
	if err != nil {
		return Session{}, "", err
	}
	if previousHash, ok := secretHash(previousToken); ok {
		_, err = tx.Exec(ctx, `UPDATE staff_sessions SET revoked_at=$2
			WHERE token_hash=$1 AND revoked_at IS NULL`, previousHash[:], now)
		if err != nil {
			return Session{}, "", err
		}
	}
	_, err = tx.Exec(ctx, `DELETE FROM auth_login_attempts WHERE identifier_hash=$1`, key[:])
	if err != nil {
		return Session{}, "", err
	}
	// Bounded opportunistic cleanup of expired throttle rows prevents unbounded table bloat.
	if s.policy.AttemptWindow > 0 {
		cutoff := now.Add(-s.policy.AttemptWindow)
		_, _ = tx.Exec(ctx, `DELETE FROM auth_login_attempts WHERE identifier_hash IN (
			SELECT identifier_hash FROM auth_login_attempts
			WHERE (blocked_until IS NOT NULL AND blocked_until < $1)
			   OR (blocked_until IS NULL AND window_started_at < $2)
			LIMIT 25
		)`, now, cutoff)
	}
	rows, err := tx.Query(ctx, `SELECT role_code FROM staff_roles WHERE staff_id=$1 ORDER BY role_code`, staffID)
	if err != nil {
		return Session{}, "", err
	}
	roles := make([]string, 0)
	for rows.Next() {
		var role string
		if err := rows.Scan(&role); err != nil {
			rows.Close()
			return Session{}, "", err
		}
		roles = append(roles, role)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return Session{}, "", err
	}
	if err := audit.Write(ctx, tx, audit.Event{
		ActorID: staffID,
		Action:  "auth.login_succeeded",
		Object:  audit.Object{Type: "staff", ID: staffID},
	}); err != nil {
		return Session{}, "", err
	}
	if err = tx.Commit(ctx); err != nil {
		return Session{}, "", err
	}
	return Session{StaffID: staffID, Roles: roles, CSRFToken: csrf, ExpiresAt: expires}, token, nil
}

func (s *Service) beginLoginCheck(
	ctx context.Context,
	key []byte,
	identifier string,
	now time.Time,
	staffID, passwordHash *string,
	active, accountFound *bool,
) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `INSERT INTO auth_login_attempts(identifier_hash, failures, window_started_at)
		VALUES ($1, 0, $2) ON CONFLICT (identifier_hash) DO NOTHING`, key, now)
	if err != nil {
		return false, err
	}
	var failures int
	var windowStart time.Time
	var blockedUntil *time.Time
	err = tx.QueryRow(ctx, `SELECT failures, window_started_at, blocked_until
		FROM auth_login_attempts WHERE identifier_hash=$1 FOR UPDATE`, key).Scan(&failures, &windowStart, &blockedUntil)
	if err != nil {
		return false, err
	}
	now = s.clock().UTC()
	if blockedUntil != nil && now.Before(*blockedUntil) {
		return true, nil
	}
	err = tx.QueryRow(ctx, `SELECT id::text, password_hash, active
		FROM staff_accounts WHERE login_identifier=$1`, identifier).Scan(staffID, passwordHash, active)
	if err == nil {
		*accountFound = true
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return false, err
	}
	return false, nil
}

func burnPasswordWork(password string) {
	// Unknown accounts must take comparable password-verification work.
	argon2.IDKey([]byte(password), []byte("ayurflow-no-user"), argonPasses,
		argonMemoryKiB, argonThreads, keyLength)
}

// Validate enforces account status and both expiry boundaries before refreshing
// idle time, rotating the CSRF token, and returning the consistent role snapshot.
func (s *Service) Validate(ctx context.Context, token string) (Session, error) {
	hash, ok := secretHash(token)
	if !ok {
		return Session{}, ErrSession
	}
	csrf, csrfHash, err := newSecret()
	if err != nil {
		return Session{}, err
	}
	var session Session
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		state, err := s.lockSessionMode(ctx, tx, hash, true)
		if err != nil {
			return err
		}
		session = state.Session
		_, err = tx.Exec(
			ctx,
			`UPDATE staff_sessions SET last_seen_at=$2,csrf_token_hash=$3 WHERE token_hash=$1`,
			hash[:],
			state.checkedAt,
			csrfHash[:],
		)
		return err
	})
	if err != nil {
		return Session{}, err
	}
	session.CSRFToken = csrf
	return session, nil
}

func (s *Service) Logout(ctx context.Context, token, csrf string) error {
	tokenHash, ok := secretHash(token)
	if !ok {
		return ErrSession
	}
	csrfHash, ok := secretHash(csrf)
	if !ok {
		return ErrCSRF
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		state, err := s.lockSessionMode(ctx, tx, tokenHash, true)
		if err != nil {
			return err
		}
		if subtle.ConstantTimeCompare(csrfHash[:], state.csrfHash) != 1 {
			return ErrCSRF
		}
		if _, err := tx.Exec(ctx, `UPDATE staff_sessions SET revoked_at=$2 WHERE token_hash=$1`, tokenHash[:], state.checkedAt); err != nil {
			return err
		}
		return audit.Write(ctx, tx, audit.Event{
			ActorID: state.StaffID,
			Action:  "auth.logout",
			Object:  audit.Object{Type: "staff", ID: state.StaffID},
		})
	})
}

// RevokeStaffSessions is called in the same transaction as an account disable.
func RevokeStaffSessions(ctx context.Context, tx pgx.Tx, staffID string, at time.Time) error {
	_, err := tx.Exec(ctx, `UPDATE staff_sessions SET revoked_at=$2
		WHERE staff_id=$1 AND revoked_at IS NULL`, staffID, at.UTC())
	return err
}

func newSecret() (string, [32]byte, error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", [32]byte{}, err
	}
	return base64.RawURLEncoding.EncodeToString(raw[:]), sha256.Sum256(raw[:]), nil
}

func secretHash(encoded string) ([32]byte, bool) {
	// 32 random bytes encoded with RawURLEncoding is always exactly 43 characters.
	if len(encoded) != 43 {
		return [32]byte{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil || len(raw) != 32 {
		return [32]byte{}, false
	}
	return sha256.Sum256(raw), true
}
