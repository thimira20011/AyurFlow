# AyurFlow Documentation Hub

[Project Overview & Quick Start](../README.md) · [Security Policy](../SECURITY.md) · [Contributing](../CONTRIBUTING.md)

## Technical Reference

| Document | Contents |
| --- | --- |
| [Architecture](architecture.md) | System diagram, request lifecycle, module boundaries, concurrency & idempotency conventions |
| [Database & Migrations](database.md) | Entity-relationship diagram, all 28 tables, migration catalog (`000001`–`000019`), immutability triggers, and role grants |
| [Security Model](security.md) | Authentication/CSRF sequence, rate limiting, 7-role RBAC & record isolation, audit redaction, headers, and container/TLS hardening |
| [OpenAPI 3.1.0 Spec](api/openapi.yaml) | Truthful HTTP contract for all 72 implemented `/api/v1` endpoints |
| [API Conventions & Contracts](api/README.md) | Shared HTTP conventions, error codes, idempotency rules, and module contract design notes |
| [Backend Developer Guide](../backend/README.md) | Go `1.27.5` executables, package map, environment variables, and verification commands |
| [Frontend Developer Guide](../frontend/README.md) | Next.js `16.3.8` route map, session/CSRF client, accessibility/Unicode rules, and test suites |
| [Migration Runner](../backend/db/README.md) | Running `cmd/migrate`, numbering rules (`000020+`), and legacy prefix notes |
| [Synthetic Staff Seed](../backend/db/seeds/README.md) | Bootstrapping isolated development staff accounts with `cmd/seedstaff` |

## Staff Guides

| Role / Workflow | Guide |
| --- | --- |
| Create staff accounts, assign roles, or disable access (`administrator`) | [Staff administration](guides/member-a-administration.md) |
| Register a patient, record a consultation, or manage a care plan (`receptionist`, `clinician`) | [Patient and clinical workflows](guides/member-b-staff.md) |
| Book a session, manage availability, or record therapy delivery (`receptionist`, `therapist`) | [Scheduling and delivery](guides/member-c-scheduling.md) |
| Manage botanical batches, flat recipes, snapshots, consumption & traceability (`dispensary`, `report_reader`) | [Inventory, preparation, and reports](guides/member-d-inventory.md) |
| Issue an invoice, record payments, or review outstanding balances (`billing`, `report_reader`) | [Billing and receipts](guides/member-e-billing.md) |
| Rehearse the full cross-role clinic journey and handover | [Staff and operator walkthrough](operations.md#ops-03-walkthrough-and-handover) |

## Deployment, Operations & Recovery

- [Pilot HTTPS Deployment](../deploy/README.md) — standalone `deploy/compose.pilot.yaml`, Caddy proxy, least-privilege DB provisioning, and `runtime-grants.sql`
- [Render & Neon Setup](../deploy/neon.md) — hosted synthetic environment configuration and verification records
- [Operations Runbook](operations.md) — setup, maintenance-window migrations, availability diagnosis, outage handling, and controlled re-entry
- [Encrypted Backups & Isolated Recovery](../deploy/backups/README.md) — scheduled `pg_dump` → `age` backups, freshness monitoring, and restore verification
- [Clean Startup & Persistence Verification](../deploy/verification/README.md) — disposable `TASK-OPS-04` Docker Compose smoke verification

## Testing, Governance & Acceptance Evidence

- [CI & Local Test Guide](ci-and-test-guide.md) — all CI jobs, local test commands, toolchain recovery, and Go security patch history
- [Full-Stack Browser E2E Setup](../frontend/tests/fullstack/README.md) — running live HTTPS + Go + PostgreSQL Playwright checks
- [Implementation Plan](implementation-plan.md) — current repository status, module build rules, and release gates
- [Decision Register](decisions.md) — provisional development specifications and open clinic/team decisions (`DEC01`–`DEC08`)
- [Task Board](task-board.md) — 64-task tracking register, module owners, and peer-review pairs
- [Acceptance Register](testing.md) — SRS `AT01`–`AT17` evidence index, [linked patient-to-receipt fixture](qa/patient-to-receipt-fixture.md), and [AT14 performance baseline](evidence/member-a-at14-2026-11-26.md)
- [Source Baseline](source-documents.md) — proposal, SRS v1.0, and team task plan provenance
