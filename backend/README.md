# AyurFlow Backend (Go / Gin / PostgreSQL)

The backend owns authentication, CSRF enforcement, role and record-level authorization, workflow business rules, ACID PostgreSQL transactions, and transactional audit logging behind `/api/v1`.

## Requirements

- **Go:** `1.27.5` (pinned in [`go.mod`](go.mod))
- **Database:** PostgreSQL `17+` with the `btree_gist` extension enabled

## Executables (`cmd/`)

| Command | Purpose | Included in Container Stage |
| --- | --- | --- |
| `cmd/api` | Main HTTP API server (`/api/v1`) | `runtime` (default production image) |
| `cmd/migrate` | Embedded forward-only SQL migration runner (`000001`–`000019`) | `maintenance` only |
| `cmd/seedstaff` | Development-only synthetic staff bootstrap (`APP_ENV=development` guard) | `maintenance` only |

## Package Structure (`internal/`)

| Package | Responsibility |
| --- | --- |
| `config` | Environment & secret-file loading (`DATABASE_URL` / `DATABASE_URL_FILE`), `sslmode=verify-full` validation, explicit `AUTH_*` policy parsing |
| `platform/database` | `pgxpool` configuration tuned for PostgreSQL / Neon Serverless (`DB_MAX_CONNS`, idle/lifetime/jitter, `QueryExecModeCacheDescribe`, `lock_timeout`, `statement_timeout`, `idle_in_transaction_session_timeout`) |
| `auth` | Argon2id password hashing/verification (executed outside DB transactions), server-hashed opaque sessions, CSRF rotation, per-identifier throttling, and transactional auth lifecycle audits |
| `authorization` | Shared role and record-level policy adapters (patients, clinical assignments, scheduling, reports) |
| `audit` | Same-transaction append-only `audit_events` writer (`tx` required; failed audit rolls back business mutation) |
| `administration` | Controlled staff creation, role replacement (self-edit blocked), account disabling (self-disable blocked), and session revocation |
| `patients` | Reception patient registration (`AYUR-PT-XXXXX`), optional normalized NIC/Passport uniqueness, 3-attribute no-ID confirmation, Unicode search, and optimistic-concurrency edits |
| `consultations` | Clinician assignment management (self-assignment blocked), consultation drafts, immutable signing, and append-only correction addenda |
| `clinical` | Single ordered care pathway (`Preparatory → Primary → Recovery`), stage readiness approval, guarded advancement, hold/resume/cancel, and clearance adapter for scheduling |
| `scheduling` | Therapy rooms, non-overlapping room/therapist availability windows, conflict-safe `[start, end)` bookings, atomic rescheduling, clearance-gated start, and assigned-therapist delivery completion |
| `inventory` | Fixed-precision (`0.001 g`) botanical items and batches, `Asia/Colombo` expiry/block eligibility, flat recipes with Round Half Up scaling, immutable undeducted snapshots, atomic `operationId` consumption, stock availability report, and bidirectional traceability |
| `billing` | Integer LKR minor-unit draft invoices, atomic issue/freeze, draft-only void, idempotent `operationId` cash and direct-deposit receipts with overpayment protection, derived balances, and bounded outstanding aging report |
| `reports` | Cross-module report access coordination |
| `transport/http` | Gin router, security headers, metadata-only 5xx/panic logging (`slog`), dual-bucket per-IP login rate limiter, strict JSON decoding, session/CSRF middleware, and 72 `/api/v1` route handlers |

## Configuration

Go reads process environment variables directly (it does not auto-load `.env` files). See [`.env.example`](.env.example) and the root [Configuration Reference](../README.md#configuration-reference).

Key behaviors:
- Supply **either** `DATABASE_URL` **or** `DATABASE_URL_FILE`, never both (setting both fails closed).
- Outside `development` and `test` (`APP_ENV=pilot` on remote FQDNs, or any host under `APP_ENV=production`), `DATABASE_URL` must specify `sslmode=verify-full`.
- Protected routes are registered only when `AUTH_ENABLED=true` and every `AUTH_*` setting (`AUTH_ALLOWED_ORIGIN`, `AUTH_IDLE_TIMEOUT`, `AUTH_ABSOLUTE_TIMEOUT`, `AUTH_ATTEMPT_LIMIT`, `AUTH_ATTEMPT_WINDOW`, `AUTH_BLOCK_DURATION`) is explicitly valid.

## Engineering Rules

1. **Parameterized SQL only:** Never concatenate user input into SQL strings.
2. **Forward-only migrations:** Add new numbered files in `db/migrations/`; never edit or rename applied migrations (`000001`–`000019`). See [`db/README.md`](db/README.md) and [`../docs/database.md`](../docs/database.md).
3. **Transactional audits:** Critical mutations insert into `audit_events` in the same `pgx.Tx`; audit failure aborts the business change.
4. **No secret or note leakage:** Structured logs and error envelopes must never contain passwords, session tokens, CSRF tokens, or clinical note text.
5. **Standard HTTP error codes:** `400` malformed request, `401` unauthenticated/invalid credentials, `403` forbidden/CSRF/origin failure, `404` missing or record-restricted resource, `409` state/concurrency/uniqueness conflict, `422` domain validation error, `429` per-IP login rate limit, `503` service/database unavailable.

## Local Development & Verification

Run from `backend/`:

```powershell
# Apply pending migrations
go run ./cmd/migrate

# Start API server
go run ./cmd/api

# Format, vet, unit test, and build
gofmt -l .
go mod tidy
go vet ./...
go vet -tags=integration ./...
go test -race -shuffle=on -count=1 ./...
go build ./...

# Compile PostgreSQL integration tests without a database
go test -tags=integration -run '^$' ./...

# Run full PostgreSQL integration tests (requires disposable PostgreSQL)
$env:TEST_DATABASE_URL = 'postgres://ayurflow_test:password@127.0.0.1:5432/ayurflow_test?sslmode=disable'
go test -race -tags=integration -shuffle=on -count=1 -timeout=5m ./...

# Vulnerability scan
go run golang.org/x/vuln/cmd/govulncheck@v1.9.0 ./...
```

See [`../docs/api/openapi.yaml`](../docs/api/openapi.yaml) for the complete HTTP contract and [`../docs/ci-and-test-guide.md`](../docs/ci-and-test-guide.md) for CI checks.
