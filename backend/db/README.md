# Database Migrations

Run `go run ./cmd/migrate` from `backend/` with either `DATABASE_URL` or `DATABASE_URL_FILE` set. Forward migrations are embedded in the binary via `go:embed`, executed in filename order, recorded in `schema_migrations`, and serialized with a namespaced transaction advisory lock (`pg_advisory_xact_lock(5109, 4)`). All pending migrations in a run commit atomically in a single transaction.

## Current Migration Sequence (`000001`–`000019`)

20 forward-only `.up.sql` files create all **28 application tables**, `btree_gist` scheduling exclusions, immutability triggers, and performance indexes across all six modules. See [`docs/database.md`](../../docs/database.md) for the complete entity-relationship diagram, full migration table, and trigger summary.

- **Legacy dual `000004` prefix:** Both `000004_audit_integrity.up.sql` and `000004_billing.up.sql` were merged early under prefix `000004`. `migrate.go` keys `schema_migrations` by full path and explicitly allowlists only this legacy pair while rejecting any new duplicate six-digit prefix (`migrate_test.go`). Never rename or edit an applied migration.
- **Next migration number:** Start new schema changes at `000020_<description>.up.sql` after checking the latest `dev` branch.

## Authoring Rules

1. **Forward-only:** There is deliberately no automatic down migration; fix forward after reviewing backup/restore procedures.
2. **Non-superuser safe:** Pilot and CI migrations run as a non-superuser schema owner (`ayurflow_migrator`). Do not add `CREATE EXTENSION` statements unless the extension (`btree_gist`) is pre-provisioned by the DBA.
3. **Update runtime grants:** Whenever a new table or sequence is added, update [`deploy/runtime-grants.sql`](../../deploy/runtime-grants.sql) and [`runtime_grants_integration_test.go`](runtime_grants_integration_test.go) in the same PR.
4. **Data types:** Use `timestamptz` (UTC) for instants, `date` for expiry dates, `BIGINT` minor units for LKR money, and fixed-precision `NUMERIC(..., 3)` for botanical grams.
5. **No automatic credentials:** Migrations never seed default staff accounts; use [`seeds/README.md`](seeds/README.md) (`cmd/seedstaff`) for isolated development fixtures only.

## Verification

Every PR runs fresh migration, repeat idempotency, immutability trigger, and least-privilege runtime-grant checks against PostgreSQL `17.11` in CI (`integration` and `clean-start` jobs). Run locally against a disposable database:

```powershell
Set-Location backend
$env:TEST_DATABASE_URL = 'postgres://ayurflow_test:password@127.0.0.1:5432/ayurflow_test?sslmode=disable'
go test -race -tags=integration -count=1 ./db/...
```
