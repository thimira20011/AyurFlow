# Contributing to AyurFlow

Thank you for contributing to AyurFlow. Review the [project README](README.md), [Code of Conduct](CODE_OF_CONDUCT.md), and [task board](docs/task-board.md) before starting work. Each task should have one accountable owner and one peer reviewer (`A–F`, `B–C`, `D–E`).

## Toolchain Requirements

Match the pinned repository versions so local checks match CI:

- **Go:** `1.27.5` ([`backend/go.mod`](backend/go.mod))
- **Node.js:** `22.23.2` ([`.nvmrc`](.nvmrc))
- **npm:** `10.9.8` ([`frontend/package.json`](frontend/package.json))
- **PostgreSQL:** `17.11+` with `btree_gist` (for integration & full-stack checks)

## Branching & Development Workflow

1. **Branch from `dev`:** Pull the latest `origin/dev` and create a focused branch (e.g., `feat/...`, `fix/...`, `docs/...`, or `codex/...` for agent-assisted branches). Never commit directly to `dev` or `main`.
2. **Coordinate shared contracts:** Review the [implementation plan](docs/implementation-plan.md) and [decision register](docs/decisions.md) before altering shared schemas, auth rules, or cross-module APIs.
3. **Database migrations:** Add forward-only six-digit numbered migrations in `backend/db/migrations/` starting at the next free prefix (`000020+`). Never edit or rename an applied migration (`000001`–`000019`). Update [`deploy/runtime-grants.sql`](deploy/runtime-grants.sql) and `backend/db/runtime_grants_integration_test.go` whenever new tables or sequences are introduced.
4. **Security & audit requirements:**
   - Enforce authentication, CSRF/Origin checks, role **and** record-level access in the Go backend for every protected read, write, and report.
   - Commit critical `audit_events` rows inside the same PostgreSQL transaction as the business mutation.
   - Use parameterized SQL exclusively.
   - Never log or commit passwords, session cookies, CSRF tokens, database DSNs, clinical note bodies, or real patient data.
5. **Keep documentation truthful:** Update [`docs/api/openapi.yaml`](docs/api/openapi.yaml), module READMEs, and staff guides in the same PR as behavior changes.

## Local Verification

Run the combined verification script from the repository root:

```powershell
./scripts/check.ps1
```

Or run targeted suites directly:

- **Backend:** From `backend/`, run `gofmt -l .`, `go vet ./...`, `go vet -tags=integration ./...`, `go test -race -shuffle=on -count=1 ./...`, `go test -tags=integration -run '^$' ./...`, and `go build ./...`. With a disposable `TEST_DATABASE_URL`, run `go test -race -tags=integration -shuffle=on -count=1 ./...`.
- **Frontend:** From `frontend/`, run `npm run lint`, `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:browser`.
- **Backups:** From the root, run `node --test scripts/backups/backup.test.mjs`.

See [docs/ci-and-test-guide.md](docs/ci-and-test-guide.md) for full CI details.

## Pull Request Checklist

Open pull requests against `dev` and include:

- **Summary & Task/SRS IDs:** Scope of change, owner, and peer reviewer.
- **Migrations & Config:** Any new migration files, runtime grant updates, or environment variables.
- **Verification Table:** Exact commands run locally and their results, clearly separating local runs from CI-only PostgreSQL/Docker suites.
- **Open Gates:** Any pending review, `DEC01`–`DEC08` decision, or formal acceptance sign-off (`docs/testing.md`).
