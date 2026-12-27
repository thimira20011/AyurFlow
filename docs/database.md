# Database Architecture & Migrations

AyurFlow uses PostgreSQL (`17+`, `btree_gist` extension) as its single system of record, accessed exclusively by the Go backend through `pgx/v5` (`pgxpool`) with parameterized SQL.

## Entity Relationship Overview

```mermaid
erDiagram
    staff_accounts ||--o{ staff_roles : has
    roles ||--o{ staff_roles : defines
    staff_accounts ||--o{ staff_sessions : holds
    staff_accounts ||--o{ audit_events : records

    patients ||--o| patient_identities : optional_nic_or_passport
    patients ||--o{ patient_clinician_assignments : assigned_to
    staff_accounts ||--o{ patient_clinician_assignments : clinician

    patients ||--o{ consultations : has
    consultations ||--o{ consultation_addenda : appended_with
    patients ||--o{ care_plans : follows
    consultations ||--o{ care_plans : originates
    care_plans ||--o{ plan_stages : contains
    care_plans ||--o{ plan_decisions : logs

    clinic_rooms ||--o{ resource_availability : schedules
    staff_accounts ||--o{ resource_availability : therapist_windows
    patients ||--o{ therapy_sessions : attends
    plan_stages ||--o{ therapy_sessions : fulfills
    clinic_rooms ||--o{ therapy_sessions : occupies
    staff_accounts ||--o{ therapy_sessions : delivered_by

    botanical_items ||--o{ stock_batches : stocked_in
    recipes ||--o{ recipe_ingredients : specifies
    botanical_items ||--o{ recipe_ingredients : uses
    patients ||--o{ preparations : prepared_for
    therapy_sessions ||--o{ preparations : linked_to
    recipes ||--o{ preparations : scaled_from
    preparations ||--o{ preparation_snapshot_items : freezes
    preparations ||--o| consumption_operations : confirmed_by
    preparations ||--o{ batch_consumptions : deducts
    stock_batches ||--o{ batch_consumptions : consumed_from

    patients ||--o{ invoices : billed_to
    invoices ||--o{ invoice_items : contains
    invoices ||--o{ receipts : paid_by
```

## Schema Inventory (28 Application Tables)

| Domain | Tables |
| --- | --- |
| **Identity, Throttling & Audit (6)** | `roles`, `staff_accounts`, `staff_roles`, `staff_sessions`, `auth_login_attempts`, `audit_events` |
| **Patients & Clinical Care (8)** | `patients`, `patient_identities`, `patient_clinician_assignments`, `consultations`, `consultation_addenda`, `care_plans`, `plan_stages`, `plan_decisions` |
| **Scheduling & Delivery (3)** | `clinic_rooms`, `resource_availability`, `therapy_sessions` |
| **Inventory & Preparations (8)** | `botanical_items`, `stock_batches`, `recipes`, `recipe_ingredients`, `preparations`, `preparation_snapshot_items`, `batch_consumptions`, `consumption_operations` |
| **Billing & Collections (3)** | `invoices`, `invoice_items`, `receipts` |
| **Migration Ledger (1, migrator-only)** | `schema_migrations` (never granted to the runtime role) |

## Numbered Forward Migration Catalog

Migrations live in [`backend/db/migrations/`](../backend/db/migrations/) and are embedded directly into `cmd/migrate`.

| Prefix | File | Purpose |
| --- | --- | --- |
| `000001` | `000001_foundation.up.sql` | `staff_accounts`, `roles`, `staff_roles`, `staff_sessions`, `audit_events`, and `btree_gist` |
| `000002` | `000002_reference_roles.up.sql` | Seeds the 7 clinic roles (`administrator`, `receptionist`, `clinician`, `therapist`, `dispensary`, `billing`, `report_reader`) |
| `000003` | `000003_auth_login_attempts.up.sql` | `auth_login_attempts` for PostgreSQL-backed per-identifier login throttling |
| `000004` | `000004_audit_integrity.up.sql` | Append-only triggers preventing `UPDATE`/`DELETE`/`TRUNCATE` on `audit_events` |
| `000004` | `000004_billing.up.sql` | `invoices`, `invoice_items`, `receipts` (legacy shared `000004` prefix retained; allowlisted in `migrate.go`) |
| `000005` | `000005_patients.up.sql` | `patients`, `patient_identities`, normalized identity uniqueness |
| `000006` | `000006_consultation_drafts.up.sql` | `consultations` draft storage and optimistic version tracking |
| `000007` | `000007_consultation_signing.up.sql` | Immutable signed consultation lock triggers and append-only `consultation_addenda` |
| `000008` | `000008_clinical_assignments.up.sql` | Explicit `patient_clinician_assignments` with revocation history |
| `000009` | `000009_care_pathway.up.sql` | `care_plans`, ordered `plan_stages`, and append-only `plan_decisions` |
| `000010` | `000010_patient_demographics.up.sql` | `AYUR-PT-XXXXX` registry sequence (`patient_registry_numbers`), DOB, gender, phone, address |
| `000011` | `000011_patient_postal_code.up.sql` | Residential `postal_code` for phone-absent no-ID identity confirmation |
| `000012` | `000012_pathway_stage_codes.up.sql` | Ordered pathway stage codes (`preparatory`, `primary`, `recovery`) and checklist definitions |
| `000013` | `000013_plan_start_decision.up.sql` | Plan activation (`start`) decision support and transition constraints |
| `000014` | `000014_inventory_batches.up.sql` | `botanical_items` (`base_unit = 'g'`) and fixed-precision `stock_batches` |
| `000015` | `000015_scheduling.up.sql` | `clinic_rooms`, `resource_availability`, `therapy_sessions`, and `btree_gist` non-overlap exclusions |
| `000016` | `000016_preparations.up.sql` | `recipes`, `recipe_ingredients`, `preparations`, `preparation_snapshot_items`, `batch_consumptions`, `consumption_operations` |
| `000017` | `000017_invoice_patient_reference.up.sql` | Foreign key linking `invoices.patient_id` → `patients.id` |
| `000018` | `000018_immutability_and_constraints.up.sql` | Billing immutability triggers (`invoices`, `invoice_items`, `receipts`), terminal plan guard, `protect_therapy_session_history`, `enforce_inventory_batch_retention`, `protect_assignment_history`, `UNIQUE(preparation_id)` on `consumption_operations`, and `BEFORE TRUNCATE` guards on all 15 history tables |
| `000019` | `000019_performance_indexes.up.sql` | Targeted B-tree/GiST indexes for sessions, preparations, recipes, invoices, stock batches, and patient lookups; drops 3 redundant indexes |

> **Next available migration prefix:** `000020`. The migration runner (`backend/db/migrate.go`) rejects any new duplicate numeric prefix, acquires a namespaced transaction advisory lock (`pg_advisory_xact_lock(5109, 4)`), and applies all pending files atomically in one transaction. Never edit or rename an applied migration.

## Data Type & Integrity Invariants

- **Timestamps:** Stored as `timestamptz` in UTC; displayed in `Asia/Colombo` (`UTC+05:30`). Expiry dates use PostgreSQL `date` evaluated against the current `Asia/Colombo` clinic date.
- **Money:** Stored as integer LKR minor units (`BIGINT`, e.g., `1000025` = `Rs. 10,000.25`) — zero floating-point arithmetic.
- **Botanical Weights:** Stored as fixed-precision decimal grams (`NUMERIC(..., 3)` / `0.001 g` scale, aggregated in `NUMERIC(18, 3)`).
- **Half-Open Intervals & Conflict Prevention:** Availability windows and active bookings use `[starts_at, ends_at)` (`tstzrange(..., '[)')`) backed by `btree_gist` `EXCLUDE USING gist` constraints so two active sessions can never double-book a room or therapist while adjacent back-to-back sessions share boundaries cleanly.
- **Database-Enforced Immutability (`000004`, `000007`, `000009`, `000016`, `000018`):**
  - `audit_events`, `consultation_addenda`, `plan_decisions`, `preparation_snapshot_items`, `batch_consumptions`, `consumption_operations`, and `receipts` are append-only.
  - Signed `consultations`, issued/void `invoices`, line items on non-draft invoices, terminal `care_plans`, and completed/cancelled `therapy_sessions` cannot be altered or reverted.
  - `BEFORE TRUNCATE` triggers protect all 15 history tables from bulk truncation.
- **Retry Idempotency:** `consumption_operations(operation_id)` + `UNIQUE(preparation_id)` and `receipts(operation_id)` guarantee retry safety under concurrent or repeated client submissions.

## Role Separation & Least-Privilege Grants

Production and pilot environments isolate PostgreSQL privileges across three non-superuser roles (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`):

| Role | Privileges | Purpose |
| --- | --- | --- |
| `ayurflow_migrator` | Schema/table owner; DDL; `schema_migrations` | Runs `cmd/migrate` and applies [`deploy/runtime-grants.sql`](../deploy/runtime-grants.sql) during maintenance windows |
| `ayurflow_app` | Explicit per-table DML only via [`deploy/runtime-grants.sql`](../deploy/runtime-grants.sql): `SELECT/INSERT` on 7 append-only tables, `SELECT/INSERT/UPDATE` on 15 history-retaining tables, `SELECT/INSERT/UPDATE/DELETE` on 5 mutable mapping/draft tables, `SELECT` on `roles`, sequence `USAGE` only; **no** DDL, `TRUNCATE`, or `schema_migrations` access | Runtime Go API connection (`DATABASE_URL_FILE`) |
| `ayurflow_backup` | Read-only `SELECT` via [`deploy/backups/grants.sql`](../deploy/backups/grants.sql) | Scheduled encrypted `pg_dump` exports |

`backend/db/runtime_grants_integration_test.go` verifies these boundaries against a real PostgreSQL instance on every CI run.

## Connection Pool Tuning

`backend/internal/platform/database/database.go` configures `pgxpool` for both standard PostgreSQL and Neon Serverless:
- `MaxConns`: `DB_MAX_CONNS` (default `20`, clamped `4`–`50`)
- `MaxConnIdleTime`: `3m`, `MaxConnLifetime`: `30m`, `MaxConnLifetimeJitter`: `2m`, `HealthCheckPeriod`: `30s`
- `DefaultQueryExecMode`: `pgx.QueryExecModeCacheDescribe`
- Session guardrails: `lock_timeout=8000` (8s), `statement_timeout=15000` (15s), `idle_in_transaction_session_timeout=20000` (20s)
