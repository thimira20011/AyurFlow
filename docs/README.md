# AyurFlow documentation

[Project overview and quick start](../README.md)

## Staff workflows

| I need to… | Guide |
| --- | --- |
| Create staff accounts, assign roles, or disable access | [Staff administration](guides/member-a-administration.md) |
| Register a patient, record a consultation, or manage a care plan | [Patient and clinical workflows](guides/member-b-staff.md) |
| Book a session, manage availability, or record therapy delivery | [Scheduling and delivery](guides/member-c-scheduling.md) |
| Manage stock, prepare recipes, or trace confirmed batch use | [Inventory, preparation, and reports](../frontend/src/features/inventory/README.md) |
| Issue an invoice, record a payment, or review outstanding balances | [Billing and receipts](guides/member-e-billing.md) |
| Rehearse the workflow across staff roles | [Staff and operator walkthrough](operations.md#ops-03-walkthrough-and-handover) |

## Development and testing

- [Architecture](architecture.md) shows how requests and records move through the application.
- [OpenAPI](api/openapi.yaml) is the published API description. The [contract notes](api/README.md) cover implementation details and proposals under review.
- [Database migrations](../backend/db/README.md) and [synthetic staff seeds](../backend/db/seeds/README.md) cover setup and fixture data.
- [CI and local test guide](ci-and-test-guide.md), [full-stack browser setup](../frontend/tests/fullstack/README.md), and [contributing instructions](../CONTRIBUTING.md) cover verification and review.

## Deployment and operations

- [HTTPS deployment](../deploy/README.md) and [Render and Neon setup](../deploy/neon.md) cover container deployment and the hosted synthetic environment.
- [Operations runbook](operations.md) covers migrations, outage diagnosis, and controlled re-entry.
- [Encrypted backups and isolated recovery](../deploy/backups/README.md) cover backup operation and restore checks.
- [Clean startup and persistence](../deploy/verification/README.md) explains how to verify migrations, synthetic sign-in, and restart behavior in a disposable environment.

## Requirements and acceptance

- [Source documents](source-documents.md), [implementation plan](implementation-plan.md), and [task board](task-board.md) capture scope, requirements, and ownership.
- [Decision register](decisions.md) records development choices and the decisions still needed for release.
- [Acceptance register](testing.md) links verification evidence. The [patient-to-receipt fixture](qa/patient-to-receipt-fixture.md) and [performance baseline](evidence/member-a-at14-2026-11-26.md) show how two of the cross-module checks are exercised.
