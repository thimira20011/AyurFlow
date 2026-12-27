# AyurFlow

**Single-clinic Ayurvedic patient care, therapy scheduling, botanical dispensary, and billing platform.**

AyurFlow connects front-desk patient registration, clinician consultations and ordered care pathways, manual room and therapist scheduling, fixed-precision botanical stock and actual batch consumption, LKR invoicing and direct receipts, and role-scoped reporting inside a single audited staff workspace.

> **Important status notice:** All development, automated tests, and hosted demonstrations use **synthetic data only**. Formal clinic approvals (`DEC01`–`DEC08`), formal acceptance sign-off (`AT01`–`AT17`), and real-patient data authorization (`DEC05`) are tracked separately in the [decision register](docs/decisions.md) and [acceptance register](docs/testing.md). Passing CI does not constitute clinic approval or authorization to store real patient records.

---

## Table of Contents

- [Core Workflows & Modules](#core-workflows--modules)
- [Scope & Non-Goals](#scope--non-goals)
- [System Architecture](#system-architecture)
- [Role-Based & Record-Level Access Control](#role-based--record-level-access-control)
- [Technology Stack](#technology-stack)
- [Quick Start](#quick-start)
  - [Option 1: Docker Compose (Local Development)](#option-1-docker-compose-local-development)
  - [Option 2: Run Go API & Next.js Directly](#option-2-run-go-api--nextjs-directly)
  - [Enabling Staff Authentication Locally](#enabling-staff-authentication-locally)
- [Configuration Reference](#configuration-reference)
- [Repository Structure](#repository-structure)
- [API & Database Overview](#api--database-overview)
- [Security Highlights](#security-highlights)
- [Testing & CI Quality Gates](#testing--ci-quality-gates)
- [Deployment & Operations](#deployment--operations)
- [Documentation Index](#documentation-index)
- [Team Ownership & Academic Context](#team-ownership--academic-context)
- [Contributing & License](#contributing--license)

---

## Core Workflows & Modules

```mermaid
flowchart LR
    A[1. Reception<br/>Register / Search / Confirm ID] --> B[2. Clinical Care<br/>Consultation, Sign, Addenda & Care Plan]
    B --> C[3. Scheduling & Delivery<br/>Rooms, Availability, Booking & Therapy]
    C --> D[4. Dispensary & Inventory<br/>Batches, Flat Recipes, Snapshot & Actual Use]
    A --> E[5. Billing & Receipts<br/>Draft/Issued LKR Invoices & Deposits]
    B -.->|Clinical clearance only;<br/>independent of billing| C
    D --> F[6. Reports & Audit<br/>Stock Traceability, Outstanding Aging & Audit Trail]
    E --> F
```

| Module | Staff Roles | Capabilities |
| --- | --- | --- |
| **1. Identity, Admin & Audit** | `administrator` | Controlled staff account provisioning (no public self-signup), explicit role updates with immediate session revocation, account disabling (self-disable and self-role edits blocked), clinician-to-patient assignment management, and transactional append-only critical audit logging. |
| **2. Patient Registry** | `receptionist` | Unicode-safe registration (`AYUR-PT-XXXXX` display code), optional normalized NIC/Passport duplicate detection, three-attribute no-ID identity confirmation (name + DOB + phone or postal code), and optimistic-concurrency demographic edits. |
| **3. Clinical Care** | `clinician` (assigned) | Consultation drafts, permanent signing (immutable once signed), dated correction addenda, and a single ordered care pathway (`Preparatory → Primary → Recovery`) with stage checklists, guarded advancement, reasoned hold/resume/cancel, and clearance handoff. |
| **4. Scheduling & Delivery** | `receptionist`, `therapist`, `clinician` | Therapy rooms, non-overlapping `[start, end)` availability windows, PostgreSQL exclusion-guarded room/therapist bookings, atomic rescheduling (preserves existing booking on conflict), clearance-gated session start, and delivery completion (allowed during plan hold for already-started sessions). |
| **5. Botanical Inventory & Preparation** | `dispensary`, `report_reader` | Fixed-precision grams (`0.001 g`), `Asia/Colombo` batch eligibility (`eligible`, `blocked`, `expired`, `unknown_expiry`, `depleted`), flat recipes with Round Half Up scaling, immutable undeducted preparation snapshots, manual batch selection, idempotent atomic consumption (`operationId`), and cursor-paginated bidirectional traceability. |
| **6. Billing & Collections** | `billing`, `report_reader` | Integer LKR minor-unit draft invoices, atomic issue/freeze, draft-only void, idempotent cash and labelled direct-deposit receipts (`operationId`) with overpayment prevention, derived balances, and outstanding aging reports. |

---

## Scope & Non-Goals

AyurFlow intentionally enforces a focused single-clinic scope:

- **Included:** Single clinic, server-backed staff sessions, backend-enforced role and record permissions, UTC storage with `Asia/Colombo` display, integer LKR minor units, fixed-precision decimal grams (`0.001 g`), immutable signed/issued/confirmed history, and encrypted off-host PostgreSQL backups.
- **Explicitly excluded (out of scope):** Public self-signup, automated clinical diagnosis, automated scheduling optimization, FEFO auto-picking, stock reservations, nested/recursive recipes, third-party payment gateways, refunds/credit ledgers, multi-clinic tenancy, and offline client sync.

---

## System Architecture

```mermaid
flowchart LR
    Browser[Staff Browser<br/>Next.js UI] -->|HTTPS same-origin| Proxy[Caddy Reverse Proxy<br/>Pilot / TLS 80 & 443]
    Proxy -->|/api/v1/*| API[Go / Gin API<br/>Auth, RBAC, CSRF, Domain Rules]
    Proxy -->|/*| Web[Next.js 16 App Router<br/>Staff Workspace & BFF Rewrite]
    Web -->|Server rewrite<br/>BACKEND_URL| API
    API -->|pgx v5 / pgxpool| PG[(PostgreSQL 17/18<br/>28 Tables, Triggers, btree_gist)]
```

- **Frontend (`frontend/`):** Next.js App Router serves staff interfaces and forwards same-origin `/api/v1/*` requests via server-side `BACKEND_URL`; it never opens a database connection or holds database credentials.
- **Backend (`backend/`):** Go/Gin enforces authentication, CSRF, Fetch Metadata, dual-bucket login rate limiting, role and record-level authorization, workflow invariants, and ACID PostgreSQL transactions.
- **Database (`PostgreSQL`):** System of record accessed strictly through parameterized SQL (`pgx v5`), protected by forward-only migrations (`000001`–`000019`), exclusion constraints, immutability triggers, and separated least-privilege runtime/migration/backup roles.

See [docs/architecture.md](docs/architecture.md) and [docs/database.md](docs/database.md) for detailed component diagrams, transaction boundaries, and schema design.

---

## Role-Based & Record-Level Access Control

| Role | Patients | Clinical Notes & Plans | Scheduling & Delivery | Inventory & Preparations | Billing & Receipts | Reports & Admin |
| --- | --- | --- | --- | --- | --- | --- |
| `administrator` | No | **No** (can manage assignments only; self-assignment blocked) | No | No | No | Staff accounts & roles (no self-edit/self-disable) |
| `receptionist` | Register, search, edit | Eligible booking stage lookups only (no note bodies) | Rooms, availability, book/reschedule/cancel (no observations) | No | Read-only backend projection only | No |
| `clinician` | No direct registry | Assigned patients only (notes, sign, addenda, care plans) | Read assigned sessions & observations | Reverse trace (assigned patients, API) | No | No |
| `therapist` | No | No | Own assigned sessions (start, complete with observations) | No | No | No |
| `dispensary` | No | No | No | Full catalog, batches, recipes, snapshots, consumption | No | Stock availability & traceability |
| `billing` | No | No | No | No | Draft/issue/void invoices, post receipts | Outstanding aging report |
| `report_reader` | No | No | No | Redacted stock balances (read-only) | No direct invoices | Stock, traceability & outstanding reports |

Key invariants enforced in Go and PostgreSQL:
- **Administrator alone never grants clinical access.**
- **Clinical clearance depends solely on approved care-plan stages**, never on invoice payment status.
- **Logs and audit responses omit passwords, session secrets, CSRF tokens, and clinical note bodies.**

See [docs/security.md](docs/security.md) and [SECURITY.md](SECURITY.md) for full threat-model and control documentation.

---

## Technology Stack

| Layer | Technology | Pinned Version |
| --- | --- | --- |
| Backend language & router | Go, Gin (`github.com/gin-gonic/gin`) | Go `1.27.5`, Gin `v1.12.0` |
| Database driver & hashing | `pgx/v5` (`pgxpool`), `golang.org/x/crypto` (Argon2id) | `pgx v5.11.0`, `x/crypto v0.60.0` |
| Frontend framework | Next.js App Router, React, TypeScript, Tailwind CSS | Next.js `16.3.8`, React `19.3.0`, TypeScript `5.9.3` |
| Node.js runtime & package manager | Node.js, npm (enforced via `.nvmrc` & `.npmrc`) | Node `22.23.2`, npm `10.9.8` |
| Database | PostgreSQL (`btree_gist` extension) | PostgreSQL `17.11` (CI/Compose), `18.6` (backup CI) |
| Reverse proxy & containers | Docker Compose, multi-stage Alpine images, Caddy | Alpine `3.22.6`, Caddy `2.10.2` |
| Backups & encryption | `pg_dump` / `pg_restore`, `age` X25519 | PostgreSQL client `18`, `age 1.3.2` |
| Automated testing | Go `testing` (`-race`, `-tags=integration`), `golangci-lint`, `govulncheck`, Node test runner, Playwright Chromium | Playwright `1.64.1`, `govulncheck v1.9.0` |

---

## Quick Start

### Prerequisites

- **Docker path:** Docker Engine or Docker Desktop with Compose v2.
- **Direct local path:** Go `1.27.5`, Node.js `22.23.2`, npm `10.9.8`, and PostgreSQL 17+ (or `docker compose up -d db`).

### Option 1: Docker Compose (Local Development)

From the repository root (PowerShell on Windows; use `cp .env.example .env` on macOS/Linux):

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Edit .env and set POSTGRES_PASSWORD to a URL-safe local password.
docker compose up --build -d
docker compose ps -a
```

Verify the local stack:

| Endpoint | URL | Expected |
| --- | --- | --- |
| Staff Web App | `http://localhost:3000` | Next.js app loads |
| API Liveness | `http://localhost:8080/api/v1/health` | `200 OK` (`{"status":"ok"}`) |
| API Readiness | `http://localhost:8080/api/v1/ready` | `200 OK` (`{"status":"ready"}`) |

> Root [`compose.yaml`](compose.yaml) automatically runs the `migrate` service before `backend`, binds ports to `127.0.0.1`, and leaves staff authentication disabled by default. Use `docker compose stop` to preserve the PostgreSQL volume.

### Option 2: Run Go API & Next.js Directly

1. Start PostgreSQL (`docker compose up -d db` after creating `.env`).
2. Start the Go API in Terminal 1:

```powershell
Set-Location backend
$env:DATABASE_URL = 'postgres://ayurflow:YOUR_LOCAL_PASSWORD@localhost:5432/ayurflow?sslmode=disable'
go run ./cmd/migrate
go run ./cmd/api
```

3. Start Next.js in Terminal 2:

```powershell
Set-Location frontend
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

### Enabling Staff Authentication Locally

Protected business routes are **disabled by default** until explicit HTTPS and session/throttling settings are configured (see [docs/operations.md](docs/operations.md#setup-and-first-synthetic-sign-in) and [backend/db/seeds/README.md](backend/db/seeds/README.md)):

1. Seed an isolated synthetic administrator (`APP_ENV=development`, minimum 15-character password):
   ```powershell
   Set-Location backend
   $env:APP_ENV = 'development'
   $env:SEED_STAFF_LOGIN = 'admin.synthetic'
   $env:SEED_STAFF_PASSWORD = 'synthetic-local-password-15plus'
   $env:SEED_STAFF_ROLES = 'administrator'
   go run ./cmd/seedstaff
   Remove-Item Env:SEED_STAFF_PASSWORD
   ```
2. Supply `AUTH_ENABLED=true`, `AUTH_ALLOWED_ORIGIN=https://<trusted-local-origin>`, and explicit `AUTH_*` timeout/throttle values (see [backend/.env.example](backend/.env.example)) behind a trusted local HTTPS proxy.
3. Sign in at `/sign-in` and provision separate synthetic role accounts via **Staff administration**.

---

## Configuration Reference

| Variable | Service | Required | Description |
| --- | --- | --- | --- |
| `APP_ENV` | Backend | Optional (`development`) | Runtime environment (`development`, `test`, `pilot`, `production`). Outside `development`/`test`, remote PostgreSQL DSNs must enforce `sslmode=verify-full`. |
| `HTTP_ADDR` | Backend | Optional (`127.0.0.1:8080`) | HTTP listen address (`0.0.0.0:8080` inside containers). |
| `DATABASE_URL` | Backend / Migrate | One of URL or FILE | PostgreSQL connection URI. Cannot be combined with `DATABASE_URL_FILE`. |
| `DATABASE_URL_FILE` | Backend / Migrate | One of URL or FILE | Path to a protected secret file containing the PostgreSQL DSN (up to 64 KiB). Preferred for Docker/pilot deployments. |
| `DB_MAX_CONNS` | Backend | Optional (`20`) | Maximum `pgxpool` connections (clamped to `4`–`50`). |
| `AUTH_ENABLED` | Backend | Optional | Set to `true` to register `/api/v1/auth/*` and all protected module routes. Must be unset or `true`. |
| `AUTH_ALLOWED_ORIGIN` | Backend | When `AUTH_ENABLED=true` | Exact `https://` origin (no trailing slash or path) enforced on login and mutations. |
| `AUTH_IDLE_TIMEOUT` / `AUTH_ABSOLUTE_TIMEOUT` | Backend | When `AUTH_ENABLED=true` | Positive Go durations (e.g., `15m` / `8h`); idle must not exceed absolute. |
| `AUTH_ATTEMPT_LIMIT` | Backend | When `AUTH_ENABLED=true` | Integer `1`–`100` failed attempts before per-identifier throttle activates. |
| `AUTH_ATTEMPT_WINDOW` / `AUTH_BLOCK_DURATION` | Backend | When `AUTH_ENABLED=true` | Positive Go durations controlling identifier throttle window and lockout. |
| `BACKEND_URL` | Frontend | Yes | Server-side Go API URL used by Next.js `/api/v1/*` rewrites (e.g., `http://127.0.0.1:8080`). Never store DB credentials in frontend settings. |

---

## Repository Structure

```text
AyurFlow/
├── .github/workflows/       # CI pipelines (project checks, clean-start, AT14 load test)
├── backend/
│   ├── cmd/                 # Entrypoints: api, migrate, seedstaff
│   ├── db/                  # Embedded migration runner + 20 forward migrations (000001–000019)
│   ├── internal/            # Domain modules: auth, authorization, audit, administration,
│   │                        # patients, consultations, clinical, scheduling, inventory,
│   │                        # billing, reports, config, platform/database, transport/http
│   ├── Dockerfile           # Multi-stage image: maintenance (migrate/seed) & runtime (api only)
│   └── README.md            # Backend developer guide
├── frontend/
│   ├── src/app/             # Next.js App Router pages (20 routes + error/not-found boundaries)
│   ├── src/components/      # Shared accessible dialogs, forms, tables, feedback, navigation
│   ├── src/features/        # Feature workspaces: administration, reception, patients,
│   │                        # clinical, scheduling, inventory, billing
│   ├── src/lib/             # API client (CSRF, timeout, in-flight lock), formatting, nav policy
│   ├── tests/               # Node unit tests, mocked Chromium browser specs, fullstack HTTPS specs
│   └── README.md            # Frontend developer guide
├── deploy/                  # Standalone pilot Compose, Caddyfile, runtime-grants.sql,
│                            # Neon/Render setup, encrypted backups, OPS-04 smoke verification
├── docs/                    # Architecture, database, security, OpenAPI 3.1.0, operations,
│                            # staff guides, decision register, audits & acceptance evidence
├── scripts/                 # Local check script (check.ps1) and encrypted backup/restore CLIs
├── tests/                   # Shared synthetic fixtures and acceptance materials
├── compose.yaml             # Local development Docker Compose stack
├── CONTRIBUTING.md          # Branching, coding, review, and PR guidelines
├── SECURITY.md              # Security policy and vulnerability reporting
└── LICENSE                  # Apache License 2.0
```

---

## API & Database Overview

- **Published OpenAPI 3.1.0 Contract:** [`docs/api/openapi.yaml`](docs/api/openapi.yaml) documents all **72 implemented `/api/v1` operations** across 56 paths and 11 route groups (`System`, `Auth`, `Administration`, `Patients`, `Clinical Assignments`, `Consultations`, `Care Plans`, `Scheduling`, `Inventory`, `Recipes & Preparations`, `Billing`, and `Reports`). See [`docs/api/README.md`](docs/api/README.md) for request/response conventions, error envelopes, pagination, and retry rules.
- **Database Schema & Immutability:** PostgreSQL schema spans **28 application tables** created via 20 forward-only migrations (`000001`–`000019`, including legacy dual `000004` audit/billing files). Database triggers enforce append-only audit logs, immutable signed consultations, locked issued invoices/receipts, terminal care-plan protection, session history protection, batch retention, and `BEFORE TRUNCATE` guards across all 15 history tables. See [`docs/database.md`](docs/database.md) and [`backend/db/README.md`](backend/db/README.md).

---

## Security Highlights

- **Password & Session Hardening:** Argon2id password verification runs strictly outside PostgreSQL transactions; sessions use opaque server-hashed tokens stored in `__Host-ayurflow_session` cookies (`Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`).
- **CSRF & Origin Defense:** Every state-changing request validates `Origin`, `Sec-Fetch-Site` (rejecting both `cross-site` and `same-site`), and a rotated `X-CSRF-Token` issued by `/auth/login` or `/auth/session`.
- **Dual-Layer Login Protection:** Bounded per-IP token buckets (`20` burst / `0.5/s` on failed credentials; `120` burst / `5/s` total ceiling) run in front of PostgreSQL per-identifier throttling.
- **Least-Privilege Runtime:** Production containers run as non-root `app` with `cap_drop: [ALL]` (`NET_BIND_SERVICE` only on Caddy), the API image excludes `migrate` and `seedstaff`, and PostgreSQL separates `ayurflow_migrator`, `ayurflow_app`, and read-only `ayurflow_backup` roles via [`deploy/runtime-grants.sql`](deploy/runtime-grants.sql).

Full details: [docs/security.md](docs/security.md) and [SECURITY.md](SECURITY.md).

---

## Testing & CI Quality Gates

Run local backend + frontend checks from the repository root:

```powershell
./scripts/check.ps1
```

GitHub Actions executes eight automated jobs across [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`clean-start.yml`](.github/workflows/clean-start.yml), and [`at14-performance.yml`](.github/workflows/at14-performance.yml):

| Job | Scope |
| --- | --- |
| `backend` | `gofmt`, `go mod tidy` drift check, `go vet`, unit tests (`-race -shuffle=on`), `golangci-lint`, `go build` |
| `integration` | Real PostgreSQL `17.11` migrations, runtime grants, concurrency/immutability/RBAC tests (`-race -tags=integration`), zero skipped tests |
| `auth-browser` | Full-stack HTTPS + Go API + PostgreSQL `17.11` + Playwright Chromium end-to-end verification (27 specs) |
| `frontend` | Exact Node/npm toolchain check, lockfile check, ESLint, Node unit tests, TypeScript check, Next.js build, Playwright Chromium browser suite (72 specs) |
| `security` | `govulncheck` on reachable Go code + advisory `npm audit --omit=dev --audit-level=high` |
| `deployment` | Pilot Compose port-exposure and secret-isolation assertions (`deploy/check-config.mjs`) + `caddy validate` |
| `backups` | Encrypted `pg_dump` → `age` export and guarded isolated restore against PostgreSQL `18.6` |
| `clean-start` | Disposable Docker Compose build, migration repeat check, synthetic seed repeat check, Unicode write, and container recreation persistence (`TASK-OPS-04`) |

See [docs/ci-and-test-guide.md](docs/ci-and-test-guide.md) and [docs/testing.md](docs/testing.md).

---

## Deployment & Operations

- **Pilot Container Stack:** Standalone [`deploy/compose.pilot.yaml`](deploy/compose.pilot.yaml) exposes only Caddy (ports 80/443), isolates database DSNs in host secret files, and separates migration execution under the `maintenance` profile. Follow [`deploy/README.md`](deploy/README.md).
- **Hosted Synthetic Environment:** Render + Neon configuration and verification records live in [`deploy/neon.md`](deploy/neon.md).
- **Encrypted Backups & Recovery:** Daily `pg_dump` streamed directly into `age` X25519 encryption with 24-hour freshness monitoring and guarded isolated restore verification (`ayurflow_restore_*`). Follow [`deploy/backups/README.md`](deploy/backups/README.md).
- **Operations & Incident Re-Entry:** Migration windows, availability diagnosis, outage handling, and staff walkthrough handover steps live in [`docs/operations.md`](docs/operations.md).

---

## Documentation Index

| Category | Documents |
| --- | --- |
| **Core Technical Docs** | [Documentation Hub](docs/README.md) · [Architecture](docs/architecture.md) · [Database & Migrations](docs/database.md) · [Security Model](docs/security.md) · [Security Policy](SECURITY.md) |
| **Component Guides** | [Backend Guide](backend/README.md) · [Frontend Guide](frontend/README.md) · [Migration Runner](backend/db/README.md) · [Synthetic Staff Seed](backend/db/seeds/README.md) |
| **API Reference** | [OpenAPI 3.1.0 Spec](docs/api/openapi.yaml) · [API Conventions & Contracts](docs/api/README.md) |
| **Staff Guides** | [Administration](docs/guides/member-a-administration.md) · [Patients & Clinical](docs/guides/member-b-staff.md) · [Scheduling & Delivery](docs/guides/member-c-scheduling.md) · [Inventory & Dispensary](docs/guides/member-d-inventory.md) · [Billing & Receipts](docs/guides/member-e-billing.md) |
| **Operations & Deployment** | [Operations Runbook](docs/operations.md) · [Pilot HTTPS Deployment](deploy/README.md) · [Render & Neon Setup](deploy/neon.md) · [Encrypted Backups](deploy/backups/README.md) · [Clean-Start Verification](deploy/verification/README.md) |
| **Governance & Evidence** | [Implementation Plan](docs/implementation-plan.md) · [Decision Register](docs/decisions.md) · [Task Board](docs/task-board.md) · [CI & Test Guide](docs/ci-and-test-guide.md) · [Acceptance Register](docs/testing.md) |

---

## Team Ownership & Academic Context

Developed as a six-member Faculty of Computing Community Project (Sabaragamuwa University of Sri Lanka) with accountable module owners and peer-review pairs (`A–F`, `B–C`, `D–E`):

| Slot | Primary Ownership | Peer Reviewer |
| --- | --- | --- |
| **Member A** | Shared Go/API platform, authentication, RBAC, audit, CI, deployment & backups | Member F |
| **Member B** | Patient registry, consultations, signing/addenda & care pathways | Member C |
| **Member C** | Therapy rooms, availability, booking, rescheduling & delivery | Member B |
| **Member D** | Botanical items, stock batches, flat recipes, preparations, consumption & traceability | Member E |
| **Member E** | Draft/issued LKR invoices, direct receipts, balances & outstanding reports | Member D |
| **Member F** | Shared frontend shell/accessibility, cross-module integration & UAT coordination | Member A |

See [`docs/task-board.md`](docs/task-board.md) for detailed task tracking and named member confirmations.

---

## Contributing & License

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening a pull request against `dev`.
- Licensed under the [Apache License 2.0](LICENSE).
