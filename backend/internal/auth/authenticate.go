package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

var ErrCSRF = errors.New("invalid csrf token")

type lockedSession struct {
	Session
	csrfHash  []byte
	lastSeen  time.Time
	checkedAt time.Time
}

// Sample expiry time after database waits, while the session/account locks are held.
func (s *Service) lockSessionMode(ctx context.Context, tx pgx.Tx, hash [32]byte, forUpdate bool) (lockedSession, error) {
	var state lockedSession
	lockClause := "FOR SHARE OF sess"
	if forUpdate {
		lockClause = "FOR UPDATE OF sess"
	}
	// Materialization takes the account lock before the session lock, matching disable.
	err := tx.QueryRow(ctx, `WITH locked_staff AS MATERIALIZED (
		SELECT staff.id FROM staff_accounts staff
		JOIN staff_sessions candidate ON candidate.staff_id=staff.id
		WHERE candidate.token_hash=$1 AND staff.active FOR SHARE OF staff
	)
	SELECT staff.id::text, sess.expires_at, sess.csrf_token_hash, sess.last_seen_at,
		COALESCE(ARRAY(SELECT role_code FROM staff_roles WHERE staff_id=staff.id ORDER BY role_code), '{}'::text[])
		FROM locked_staff staff JOIN staff_sessions sess ON staff.id=sess.staff_id
		WHERE sess.token_hash=$1 AND sess.revoked_at IS NULL
		`+lockClause, hash[:]).Scan(
		&state.StaffID,
		&state.ExpiresAt,
		&state.csrfHash,
		&state.lastSeen,
		&state.Roles,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return lockedSession{}, ErrSession
	}
	if err != nil {
		return lockedSession{}, err
	}
	if state.Roles == nil {
		state.Roles = []string{}
	}
	state.checkedAt = s.clock().UTC()
	absoluteExpired := !state.checkedAt.Before(state.ExpiresAt)
	idleExpired := !state.checkedAt.Before(state.lastSeen.Add(s.policy.IdleTimeout))
	if absoluteExpired || idleExpired {
		return lockedSession{}, ErrSession
	}
	return state, nil
}

// Authenticate validates a protected read without rotating the CSRF token.
func (s *Service) Authenticate(ctx context.Context, token string) (Session, error) {
	return s.authenticate(ctx, token, "", false)
}

// AuthenticateCSRF validates a protected mutation before refreshing idle time.
// The transport must independently enforce the configured same-origin policy.
func (s *Service) AuthenticateCSRF(ctx context.Context, token, csrf string) (Session, error) {
	return s.authenticate(ctx, token, csrf, true)
}

func (s *Service) authenticate(ctx context.Context, token, csrf string, requireCSRF bool) (Session, error) {
	hash, ok := secretHash(token)
	if !ok {
		return Session{}, ErrSession
	}
	var session Session
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		state, err := s.lockSessionMode(ctx, tx, hash, false)
		if err != nil {
			return err
		}
		session = state.Session
		if requireCSRF {
			provided, valid := secretHash(csrf)
			if !valid || subtle.ConstantTimeCompare(provided[:], state.csrfHash) != 1 {
				return ErrCSRF
			}
		}
		// Debounce idle timestamp writes to avoid per-GET WAL contention while
		// preserving accuracy well within IdleTimeout.
		refreshInterval := min(s.policy.IdleTimeout/10, 30*time.Second)
		if refreshInterval <= 0 || state.checkedAt.Sub(state.lastSeen) >= refreshInterval {
			_, err = tx.Exec(ctx, `UPDATE staff_sessions SET last_seen_at=$2 WHERE token_hash=$1`, hash[:], state.checkedAt)
			return err
		}
		return nil
	})
	if err != nil {
		return Session{}, err
	}
	// Never return the stored CSRF hash or a fresh token from middleware lookups.
	return session, nil
}
