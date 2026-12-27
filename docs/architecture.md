# Architecture

AyurFlow is a single-clinic staff application structured around a strict three-tier boundary: Next.js App Router serves the staff UI, Go/Gin enforces all security and domain rules behind `/api/v1`, and PostgreSQL stores committed records through `pgx/v5` and `pgxpool`.

```mermaid
flowchart TB
    Browser[Staff Browser<br/>1024x768 & 1366x768 · Sinhala/Tamil Unicode]
    subgraph Edge [HTTPS Edge & Web Tier]
        Caddy[Caddy Reverse Proxy<br/>TLS 80/443 · Security Headers]
        Next[Next.js 16 App Router<br/>StaffSessionProvider · /api/v1 Rewrite]
    end
    subgraph Backend [Go 1.27.5 / Gin API Tier]
        MW[Middleware Stack<br/>Security Headers · Safe Metadata Logger · Deadline<br/>Per-IP Rate Limiter · Session/CSRF/Origin Gate]
        Services[Domain Services<br/>Auth · Administration · Patients · Consultations<br/>Clinical · Scheduling · Inventory · Billing · Audit]
    end
    subgraph Data [PostgreSQL 17/18 Persistence]
        PG[(PostgreSQL<br/>28 Tables · btree_gist Exclusions<br/>Immutability & Truncate Triggers)]
        Backup[Encrypted Off-Host Backups<br/>pg_dump -> age X25519]
    end

    Browser -->|HTTPS| Caddy
    Caddy -->|/*| Next
    Caddy -->|/api/v1/*| MW
    Next -->|BACKEND_URL| MW
    MW --> Services
    Services -->|pgxpool parameterized SQL| PG
    PG -.->|Read-only ayurflow_backup| Backup
```

## Request & Transaction Flow

1. **Same-Origin Web Proxy:** The browser sends all API calls to `/api/v1/*` on the same origin. In local development, Next.js forwards `/api/v1/*` via `BACKEND_URL`; in pilot deployments, Caddy routes `/api/v1/*` directly to `backend:8080` and all UI routes to `frontend:3000`.
2. **Edge Middleware (`backend/internal/transport/http`):** Every response carries security headers and `Cache-Control: no-store`. Server errors and recovered panics emit metadata-only `slog` entries (route pattern, status, latency) without headers, cookies, or request bodies. Protected routes validate the single `__Host-ayurflow_session` cookie, exact `Origin`, `Sec-Fetch-Site`, and rotated `X-CSRF-Token`.
3. **Domain Services & Record Access:** Module services own transaction boundaries, verify both **role** and **record-level** permissions inside PostgreSQL transactions, validate domain invariants, and query exclusively with parameterized SQL.
4. **Transactional Auditing:** Every critical state change writes its `audit_events` row inside the same `pgx.Tx`. A failed audit write rolls back the entire business mutation.

## Module Boundaries & Relationships

| Module | Owns | Cross-Module Contracts |
| --- | --- | --- |
| **Auth, Admin & Audit** (`auth`, `authorization`, `administration`, `audit`) | Staff accounts, roles, server sessions, login throttling, transactional `audit_events` | Supplies `RequireSession`, role/record adapters, and shared `audit.Writer` to all business modules |
| **Patients** (`patients`) | `patients`, `patient_identities`, `AYUR-PT-XXXXX` codes, 3-attribute no-ID confirmation | Referenced by consultations, care plans, sessions, preparations, and invoices |
| **Clinical Care** (`consultations`, `clinical`) | Clinician assignments, consultation drafts/signing/addenda, ordered care pathways (`Preparatory → Primary → Recovery`), stage readiness checks, hold/resume/cancel | Exposes clinical clearance interface to Scheduling (`CanBook` / `CanStartSession`); never coupled to Billing |
| **Scheduling & Delivery** (`scheduling`) | Therapy rooms, `[start, end)` availability windows, bookings, atomic rescheduling, assigned-therapist start/completion | Validates approved current stage via Clinical; enforces room/therapist non-overlap via `btree_gist` exclusions |
| **Inventory & Preparations** (`inventory`) | Botanical items (`g`), fixed-precision `0.001 g` stock batches, flat recipes, immutable undeducted snapshots, manual batch consumption, stock availability & traceability reports | Links preparations to patient + therapy session without reading clinical notes |
| **Billing** (`billing`) | Draft/issued/void LKR invoices, line items, cash & labelled direct-deposit receipts, derived balances, outstanding aging report | Links invoices to patient UUID or `AYUR-PT-XXXXX` code; independent of clinical clearance |

## Concurrency, Idempotency & Data Conventions

- **Time & Units:** All instants are stored in UTC (`timestamptz`) and displayed in `Asia/Colombo`; expiry dates use `Asia/Colombo` clinic date (`date`); money uses integer LKR minor units (`BIGINT`); botanical weights use fixed-precision decimal grams (`0.001 g`, Round Half Up scaling).
- **Optimistic Concurrency:** Patient demographics, consultation drafts, care-plan transitions, and recipe edits require matching `version` numbers and reject stale writes with `409 conflict`.
- **Conflict-Safe Scheduling:** `therapy_sessions` and `resource_availability` enforce half-open `[start, end)` intervals with `btree_gist` exclusion constraints; `ChangeAvailability` locks all windows for the resource `ORDER BY id FOR UPDATE` to eliminate multi-window write skew; rescheduling commits atomically or leaves the prior booking intact.
- **Retry-Safe Mutations (`operationId`):** Confirmed stock consumption (`POST /preparations/{id}/confirm-consumption`) and payment receipts (`POST /invoices/{id}/receipts`) require a client-generated UUID `operationId`. Replaying the identical payload returns the original committed result without double-deducting stock or double-posting money; conflicting payloads on the same `operationId` return `409 conflict`.
- **Lock Ordering & Advisory Locks:** Consumption locks batches in ascending `batch_id` order to prevent deadlocks; module advisory locks use distinct namespaced keys (`5109` family) so modules never contend on lock IDs.

## Configuration & Deployment Modes

- **Local Development ([`compose.yaml`](../compose.yaml)):** Loopback HTTP, PostgreSQL 17, automatic `migrate` (`maintenance` target) before `backend` (`runtime` target), auth disabled by default.
- **Pilot Candidate ([`deploy/compose.pilot.yaml`](../deploy/compose.pilot.yaml)):** Public Caddy TLS boundary on ports 80/443, external PostgreSQL with `sslmode=verify-full`, host secret files (`DATABASE_URL_FILE`), separate `ayurflow_migrator` and `ayurflow_app` roles ([`deploy/runtime-grants.sql`](../deploy/runtime-grants.sql)), explicit maintenance-profile migrations.
- **Hosted Synthetic Environment ([`deploy/neon.md`](../deploy/neon.md)):** Render + Neon Serverless setup and encrypted GitHub Actions backups ([`deploy/backups/README.md`](../deploy/backups/README.md)).

**Related docs:** [Database & Migrations](database.md) · [Security Model](security.md) · [OpenAPI 3.1.0](api/openapi.yaml) · [Backend Guide](../backend/README.md) · [Frontend Guide](../frontend/README.md)
