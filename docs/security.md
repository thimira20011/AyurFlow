# Security Architecture & Threat Model

This document describes the security controls implemented in AyurFlow across HTTP transport, authentication, authorization, auditing, PostgreSQL storage, containers, and backups. For vulnerability reporting instructions, see [`SECURITY.md`](../SECURITY.md).

## Authentication & Session Lifecycle

```mermaid
sequenceDiagram
    participant B as Staff Browser
    participant N as Next.js (/api/v1 rewrite)
    participant G as Go / Gin API
    participant P as PostgreSQL

    B->>N: POST /api/v1/auth/login (Origin, JSON credentials)
    N->>G: Forward request
    G->>G: Check Origin + dual-bucket per-IP rate limit
    G->>P: Tx 1: Check per-identifier throttle & read password hash
    G->>G: Verify Argon2id strictly outside DB transaction
    G->>P: Tx 2: Re-check throttle/active state, insert hashed session + auth audit event
    G-->>B: 200 OK + Set-Cookie: __Host-ayurflow_session (HttpOnly; Secure; SameSite=Strict) + csrfToken

    B->>N: Protected mutation (Cookie + Origin + Sec-Fetch-Site + X-CSRF-Token)
    N->>G: Forward request
    G->>G: Validate Origin, Sec-Fetch-Site (reject cross-site & same-site), single session cookie
    G->>P: Lock session FOR SHARE, check idle/absolute expiry + roles + CSRF hash
    G->>P: Execute module rule + transactional audit_events insert
    G-->>B: 200/201/204 + Security headers + Cache-Control: no-store
```

### Controls

1. **Password Storage & Verification (`backend/internal/auth`):**
   - Passwords are hashed with Argon2id (minimum 15 characters enforced for staff creation and `cmd/seedstaff`; 1024-byte UTF-8 ceiling).
   - Verification executes strictly outside database transactions so slow hashing cannot hold PostgreSQL connections or locks.
   - Login failures always return a generic `401 invalid_credentials` envelope without disclosing whether an account exists, is disabled, or is throttled.
2. **Dual-Layer Login Rate Limiting (`ratelimit.go`, `auth/session.go`):**
   - **Per-IP token buckets (in-memory, bounded to 4,096 IPs):** Tight failed-credential bucket (`20` burst, `0.5/s`) stops brute-force and credential stuffing before Argon2id runs, paired with a higher total ceiling (`120` burst, `5/s`) so shared clinic NATs do not lock out sequential valid staff logins.
   - **Per-identifier PostgreSQL throttle (`auth_login_attempts`):** Locks an identifier after `AUTH_ATTEMPT_LIMIT` failed attempts within `AUTH_ATTEMPT_WINDOW` for `AUTH_BLOCK_DURATION`, with bounded opportunistic cleanup of expired rows.
3. **Server-Backed Sessions & Cookies:**
   - Session secrets are high-entropy random tokens stored **hashed** in `staff_sessions`; raw tokens never persist in the database or logs.
   - Cookies use the `__Host-ayurflow_session` prefix with `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, and no `Domain` attribute.
   - Both idle (`AUTH_IDLE_TIMEOUT`) and absolute (`AUTH_ABSOLUTE_TIMEOUT`) expiries are enforced server-side. `last_seen_at` writes are debounced (`min(IdleTimeout/10, 30s)`) while keeping `FOR SHARE` row locking to prevent concurrent revocation races.
   - Logging out, changing roles, or disabling an account immediately revokes active target sessions inside the same transaction.
4. **CSRF & Origin Defense:**
   - Every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) verifies exact `Origin == AUTH_ALLOWED_ORIGIN`, rejects `Sec-Fetch-Site` values of `cross-site` or `same-site`, rejects duplicate session cookies (`singleSessionCookie`), and verifies a rotated `X-CSRF-Token` issued by `/auth/login` or `/auth/session`.
   - Frontend `StaffSessionProvider` guards `window.focus` session refreshes with `isMutationInFlight()` so background refreshes do not race active writes.

## Authorization: Role & Record-Level Boundaries

Every protected endpoint enforces authentication and backend authorization before returning or mutating data. Record-restricted endpoints return `404 not_found` rather than `403` to prevent resource existence oracles (including checking authorization inside the transaction before validating consultation mutation payloads).

| Principle | Enforced Behavior |
| --- | --- |
| **Administrator ≠ clinical access** | `administrator` manages staff accounts, roles, and clinician assignments only; direct reads/writes to patients, consultations, plans, sessions, inventory, or billing are denied. |
| **No privilege self-escalation or lockout** | Administrators cannot edit their own roles or disable their own account (`409 conflict`), and cannot assign themselves as a clinician (`403 forbidden`). |
| **Assigned-clinician isolation** | Consultations and care plans require both the `clinician` role and an active `patient_clinician_assignments` row; revoking assignment cuts off note access immediately. |
| **Assigned-therapist delivery** | Only the therapist assigned to a session may start or complete it; session start verifies live clinical clearance inside the transaction. |
| **Observation & internal-field redaction** | Reception cannot view clinical delivery observations on `/sessions`; `report_reader` cannot view internal `blockReason`, `blockedBy`, `blockedAt`, or `receivedBy` fields on `/inventory/batches` and cannot access direct invoice routes. |
| **Billing / clinical decoupling** | Invoice balance or payment status never blocks clinical care or therapy session start. |

## Audit Trail & Privacy Redaction

- **Transactional integrity:** Critical business mutations insert their `audit_events` record inside the same `pgx.Tx`; if the audit insert fails, the entire mutation rolls back.
- **Auth lifecycle auditing:** `auth.login_succeeded`, `auth.login_failed`, `auth.login_blocked`, and `auth.logout` commit transactionally alongside session/throttle changes.
- **Append-only enforcement:** Database triggers (`000004`, `000018`) reject `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_events`, and `ayurflow_app` holds only `SELECT, INSERT` on `audit_events`.
- **Zero secret/note logging:** `safeMetadataLogger()` logs only method, route pattern, status, and latency on 5xx/panics; panics discard default Gin stack dumps to `io.Discard`. Fullstack CI (`tests/fullstack/auth.spec.ts`) asserts that password, CSRF, session cookie, and clinical-note canaries never appear in service logs or `audit_events`.

## HTTP Security Headers

Applied at all three layers (Go API, Next.js frontend, and Caddy reverse proxy):

- `Strict-Transport-Security: max-age=63072000; includeSubDomains` (Next.js & Caddy)
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer` (API) / `strict-origin-when-cross-origin` (Web & Caddy)
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Content-Security-Policy`: `default-src 'none'; frame-ancestors 'none'` on API responses; restrictive self-origin CSP on Next.js; `Cache-Control: no-store` on API responses; `X-Powered-By` and `Server` headers removed.

## Infrastructure, Database & Backup Hardening

- **Database TLS:** Outside `development` and `test`, `backend/internal/config` enforces `sslmode=verify-full` on all remote PostgreSQL FQDNs (and all hosts in `production`).
- **Secrets Isolation:** Pilot Compose (`deploy/compose.pilot.yaml`) passes DSNs only through `DATABASE_URL_FILE` host secrets, separates `application_database_url` and `migration_database_url`, and never passes database secrets to `frontend` or `proxy`.
- **Container Hardening:** Multi-stage `backend/Dockerfile` builds a default `runtime` image containing **only** `/usr/local/bin/api` (excluding `migrate` and `seedstaff`, which live solely in the `maintenance` stage). Containers run as non-root `app` with `no-new-privileges:true` and `cap_drop: [ALL]` (`NET_BIND_SERVICE` only on Caddy).
- **Encrypted Off-Host Backups:** `scripts/backups/backup.mjs` streams `pg_dump` directly into `age` X25519 ciphertext (never writing plaintext dumps to disk); `restore.mjs` verifies target naming (`ayurflow_restore_*`), rejects source/non-empty databases, verifies SHA-256 checksums, and cleans up temporary decrypted files.
