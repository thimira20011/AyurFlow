# Architecture

AyurFlow is a single-clinic application. The Next.js App Router serves the staff workspace. Go/Gin handles business operations behind the versioned API, and PostgreSQL stores committed records through pgx v5 and pgxpool.

```mermaid
flowchart LR
    Staff[Staff browser] -->|HTTPS| Web[Next.js staff workspace]
    Web -->|"/api/v1 rewrite"| API[Go / Gin API]
    API -->|pgxpool| DB[(PostgreSQL)]
```

## Request and data flow

1. The frontend sends requests to `/api/v1` on the same origin. Next.js forwards them to the API using its server-side `BACKEND_URL`.
2. Go HTTP handlers parse requests and translate service outcomes into status codes and API responses. Shared middleware checks staff sessions and CSRF on protected writes.
3. Module services check role and record access, enforce workflow rules, and own transaction boundaries. Repositories and service queries use parameterized SQL.
4. For critical writes, the audit event commits in the same transaction as the business change. An audit failure rolls the write back.

| Workflow | Relationships and boundaries |
| --- | --- |
| Patient care | A patient can have consultations and a care plan. Clinical record access depends on explicit patient assignment. Signed consultations retain dated corrections. |
| Scheduling and delivery | Bookings link a patient, plan stage, room, and therapist. Room and therapist exclusions enforce non-overlapping active bookings. Session start checks the therapist assignment and clinical clearance. |
| Inventory and preparation | Preparations keep an immutable snapshot of the recipe and required quantities. Only confirmed consumption changes stock in this workflow and creates batch-to-patient traceability. |
| Billing | Invoices link to patients, and receipts link to issued invoices. Clinical clearance is independent of payment state. |
| Reporting | Outstanding invoices, stock balances, and confirmed-use traces have separate backend access rules. Reports draw from committed records. |

## Shared conventions

- Store instants in UTC and display them in `Asia/Colombo`. Store money in integer LKR minor units and grams at fixed decimal precision. See the [decision register](decisions.md) for the DEC03 and DEC04 business rules and their review status.
- Treat booking windows as half-open intervals, `[start, end)`. Adjacent bookings can share a boundary time.
- Use operation IDs for receipt and consumption retries. The server checks the retry against the original operation before returning its outcome.
- Use opaque server-side sessions and secure cookies. Clinical access requires the applicable assignment independently of staff administration. Logs and audit views omit credentials, session secrets, and clinical note bodies.

## Configuration and deployment

[Development Compose](../compose.yaml) provides loopback HTTP, PostgreSQL, and automatic migration ordering. [Pilot Compose](../deploy/README.md) puts Caddy at the public boundary and uses separate migration and application database privileges. The [hosted setup record](../deploy/neon.md) describes the Render and Neon synthetic environment.

[Database migrations](../backend/db/README.md) · [OpenAPI](api/openapi.yaml) · [API contract notes](api/README.md) · [Test and acceptance evidence](testing.md)
