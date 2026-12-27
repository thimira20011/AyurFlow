# Security Policy

## Scope & Data Handling

AyurFlow is a single-clinic healthcare operations application. All development, testing, CI pipelines, and public repository artifacts use **synthetic data only**.

- Never commit real patient demographics, clinical notes, staff passwords, session tokens, database credentials, TLS private keys, or backup decryption keys to Git, issues, pull requests, screenshots, or test artifacts.
- Do not bypass backend authentication, CSRF checks, TLS verification (`sslmode=verify-full`), database triggers, or role/record boundaries when diagnosing issues.

## Reporting a Vulnerability

If you discover a security vulnerability in AyurFlow:

1. **Do not** open a public GitHub issue containing exploit details, credentials, or sensitive payloads.
2. Report it privately using GitHub Security Advisories for this repository (or contact the repository maintainer / Member A directly through private team channels).
3. Include:
   - Affected component, endpoint, or file path.
   - Minimal reproduction steps using **synthetic** inputs only.
   - Observed vs. expected security boundary behavior and impact assessment.

We aim to acknowledge reports promptly, validate the issue in an isolated environment, and coordinate a fix before public disclosure.

## Supported Baseline

Security updates and dependency patches are applied to the active `dev` integration branch and promoted to release branches.

| Component | Baseline | Automated Security Check |
| --- | --- | --- |
| Go backend | Go `1.27.5` (`backend/go.mod`) | `govulncheck` in `.github/workflows/ci.yml` (`security` job) |
| Frontend dependencies | Next.js `16.3.8` / React `19.3.0` | Advisory `npm audit --omit=dev --audit-level=high` in CI (`security` job) |
| Container runtime | Alpine `3.22.6`, Caddy `2.10.2`, non-root `app`, `cap_drop: [ALL]` | Pilot exposure & secret isolation check (`deployment` job) |
| PostgreSQL privileges | Separate `migrator`, `app`, and `backup` roles (`deploy/runtime-grants.sql`) | Real PostgreSQL `runtime_grants_integration_test.go` (`integration` job) |

## Security Architecture Summary

Key controls implemented across the codebase (detailed in [docs/security.md](docs/security.md)):

- **Authentication & Sessions:** Argon2id password verification outside DB transactions; opaque server-hashed session tokens in `__Host-ayurflow_session` cookies (`Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`); idle and absolute session expiry; immediate session revocation on logout, role change, or disable.
- **Brute-Force & Abuse Protection:** Dual-bucket per-IP token limiter on `/api/v1/auth/login` (`20` burst / `0.5/s` on failed credentials + `120` burst / `5/s` hard ceiling) backed by PostgreSQL per-identifier throttling.
- **CSRF & Origin Isolation:** Same-origin `Origin` checks, `Sec-Fetch-Site` enforcement (rejecting `cross-site` and `same-site`), and rotated `X-CSRF-Token` validation on every protected mutation.
- **Role & Record-Level Access:** Backend-enforced 7-role RBAC plus record-level isolation (e.g., clinician patient assignment required for clinical notes; administrator alone has zero clinical-note access; therapist assignment required for session delivery).
- **Tamper-Evident Audit & Immutability:** Critical writes commit their `audit_events` record inside the same PostgreSQL transaction; database triggers block mutations on signed consultations, issued invoices/receipts, confirmed consumption, audit history, and `TRUNCATE` across all 15 history tables.
- **Transport & Secrets:** Remote PostgreSQL connections outside local dev/test require `sslmode=verify-full`; pilot Compose loads DSNs exclusively via `DATABASE_URL_FILE` host secrets; application logs omit credentials, cookies, headers, and clinical note bodies.
