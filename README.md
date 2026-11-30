# AyurFlow

AyurFlow is a staff workspace for a single Ayurvedic clinic. It connects patient registration, consultations and care plans to therapy bookings, botanical stock use, invoicing and receipts.

[Quick start](#quick-start) · [Staff guides](docs/README.md#staff-workflows) · [API reference](docs/api/openapi.yaml) · [Deployment](docs/README.md#deployment-and-operations) · [Contributing](CONTRIBUTING.md)

## What staff can do

| Work area | Workflow |
| --- | --- |
| Reception | Register and find patients, maintain demographics, and book sessions against room and therapist availability. |
| Clinical care | Record consultations, sign notes, add dated corrections, and approve care stages for assigned patients. |
| Therapy | Start assigned sessions and record delivery. |
| Dispensary | Receive and manage batches, scale recipes, save preparation snapshots, and confirm which batches were actually used. |
| Billing | Issue invoices, record direct payments, and review balances and receipt history. |
| Reports and administration | Review outstanding invoices and stock traceability with the appropriate role. Administrators manage staff accounts, roles, and clinician assignments. |

Use synthetic records in development, testing, and demonstrations. Clinic acceptance and authorization to use real patient data are tracked in the [implementation plan](docs/implementation-plan.md) and [decision register](docs/decisions.md).

## Quick start

### Start the local stack

Install Docker Engine or Docker Desktop with Compose. Run from the repository root in PowerShell. On macOS or Linux, copy `.env.example` to `.env` if you need a new local configuration.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# In .env, set POSTGRES_PASSWORD to a local development password using URL-safe characters.
docker compose up --build -d
docker compose ps -a
```

| Check | Address | Expected result |
| --- | --- | --- |
| Web app | [http://localhost:3000](http://localhost:3000) | The AyurFlow frontend loads. |
| API liveness | [http://localhost:8080/api/v1/health](http://localhost:8080/api/v1/health) | HTTP 200 when the API process is running. |
| API readiness | [http://localhost:8080/api/v1/ready](http://localhost:8080/api/v1/ready) | HTTP 200 when the API can reach PostgreSQL. |

Compose applies migrations before starting the API and keeps database data in a named volume. If startup stalls, check `docker compose logs migrate backend frontend`. Use `docker compose stop` to stop services and retain that volume.

The default stack runs over loopback HTTP with staff authentication disabled. To sign in, use the [synthetic staff setup](docs/operations.md#setup-and-first-synthetic-sign-in) with trusted local HTTPS, explicit authentication settings, and a [seeded staff account](backend/db/seeds/README.md). Staff accounts are provisioned by an administrator.

### Run Go and Next.js directly

Use Go **1.27.4**, Node.js **22.23.2**, and npm **10.9.8**, as pinned in [`backend/go.mod`](backend/go.mod), [`.nvmrc`](.nvmrc), and [`frontend/package.json`](frontend/package.json). Start PostgreSQL with `docker compose up -d db` after creating `.env`, then run the API and frontend in separate terminals.

**API** · From the repository root. Match the URL to the database settings in your local `.env`.

```powershell
Set-Location backend
$env:DATABASE_URL = 'postgres://ayurflow:YOUR_LOCAL_PASSWORD@localhost:5432/ayurflow?sslmode=disable'
go run ./cmd/migrate
go run ./cmd/api
```

**Frontend** · From the repository root in a second terminal.

```powershell
Set-Location frontend
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

| Setting | Used by |
| --- | --- |
| `DATABASE_URL` or `DATABASE_URL_FILE` | Go needs one PostgreSQL connection source. It reads the process environment. |
| `BACKEND_URL` | Next.js uses this server-side setting to forward `/api/v1` requests. It reads `frontend/.env.local` in local development. |
| `AUTH_*` | Go enables staff routes with explicitly supplied session, origin, and throttling settings. See [the backend example](backend/.env.example). |

## Architecture

The browser sends same-origin `/api/v1` requests to Next.js, which forwards them to the Go/Gin API. Go owns permissions, business rules, and transactions. PostgreSQL is the system of record and is accessed through pgx. See the [architecture guide](docs/architecture.md) for request flow and module boundaries.

| Path | Contents |
| --- | --- |
| [`frontend/`](frontend/) | Next.js App Router, staff interfaces, and browser tests. |
| [`backend/`](backend/) | API and migration commands, business modules, and numbered SQL migrations. |
| [`deploy/`](deploy/) | HTTPS configuration, database grants, backups, and startup verification. |
| [`docs/`](docs/README.md) | Staff guides, architecture, API contracts, and acceptance evidence. |
| [`tests/`](tests/) | Shared synthetic fixtures and acceptance materials. |

## Test and verify

Run `./scripts/check.ps1` from the repository root for local Go and frontend checks. For PostgreSQL integration tests, full-stack browser tests, and CI details, use the [test guide](docs/ci-and-test-guide.md). The [acceptance register](docs/testing.md) links the evidence for the SRS scenarios.

## Deploy and operate

Use the [HTTPS deployment guide](deploy/README.md), the [Render and Neon setup record](deploy/neon.md), and the [operations runbook](docs/operations.md) for the selected environment. The [backup guide](deploy/backups/README.md) and [clean startup check](deploy/verification/README.md) cover recovery and persistence.

## License

[Apache License 2.0](LICENSE).
