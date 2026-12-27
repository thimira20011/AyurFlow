# API Reference & Contracts

## Published OpenAPI 3.1.0 Contract

[`openapi.yaml`](openapi.yaml) is the authoritative HTTP contract for the AyurFlow API. It documents all **72 implemented `/api/v1` operations** across 56 paths and 11 route groups:

| Route Group | Endpoints | Primary Roles |
| --- | --- | --- |
| **System** | `GET /health`, `GET /ready` | Public (liveness & DB ping only) |
| **Auth** | `POST /auth/login`, `GET /auth/session`, `POST /auth/logout` | Public login; active staff session for session/logout |
| **Administration** | `GET/POST /admin/staff`, `PUT /admin/staff/{id}/roles`, `POST /admin/staff/{id}/disable` | `administrator` |
| **Patients** | `POST /patient-identity-confirmations`, `GET/POST /patients`, `GET/PATCH /patients/{id}` | `receptionist` |
| **Clinical Assignments** | `POST /patients/{id}/clinical-assignments`, `DELETE /patients/{id}/clinical-assignments/{clinicianId}` | `administrator` (self-assignment blocked) |
| **Consultations** | `GET/POST /patients/{id}/consultations`, `GET/PATCH /consultations/{id}`, `POST /consultations/{id}/sign`, `POST /consultations/{id}/addenda` | Assigned `clinician` only |
| **Care Plans** | `GET/POST /patients/{id}/plans`, `GET /plans/{id}`, `POST /plans/{id}/{start,advance,hold,resume,cancel}`, `POST /plans/{id}/stages/{stageId}/approve` | Assigned `clinician` only |
| **Scheduling** | `GET /scheduling/{booking-stages,therapists}`, `GET/POST /rooms`, `GET/POST /availability`, `POST /availability/{id}/change`, `GET/POST /sessions`, `POST /sessions/{id}/{reschedule,start,complete,cancel}` | `receptionist`, `therapist` (assigned), `clinician` |
| **Inventory** | `GET/POST /inventory/items`, `POST /inventory/items/{itemId}/deactivate`, `GET/POST /inventory/batches`, `POST /inventory/batches/{batchId}/block` | `dispensary`; read-only redacted batches for `report_reader` |
| **Recipes & Preparations** | `GET/POST /recipes`, `GET/PATCH /recipes/{id}`, `GET/POST /preparations`, `GET /preparations/{id}`, `POST /preparations/{id}/confirm-consumption` | `dispensary` |
| **Billing** | `GET/POST /invoices`, `GET /invoices/{id}`, `POST /invoices/{id}/items`, `DELETE /invoices/{id}/items/{itemId}`, `POST /invoices/{id}/{issue,void}`, `GET/POST /invoices/{id}/receipts`, `GET /invoices/{id}/balance` | `billing` (read-only projection for `receptionist`) |
| **Reports** | `GET /reports/inventory/stock`, `GET /reports/inventory/traceability/{batches,patients}/{id}`, `GET /reports/billing/outstanding` | `dispensary` / `billing` / `report_reader` (+ assigned `clinician` on patient reverse trace) |

> Protected endpoints are enabled only when `AUTH_ENABLED=true` and all required HTTPS origin, session timeout, and throttling settings are configured. Formal `DEC07` release approval remains tracked in [`../decisions.md`](../decisions.md).

## Shared HTTP Conventions

- **Base path:** `/api/v1`
- **Content type:** Strict `application/json` (unknown JSON fields are rejected by backend decoders).
- **Authentication & CSRF:**
  - Protected requests require the `__Host-ayurflow_session` cookie (`HttpOnly`, `Secure`, `SameSite=Strict`).
  - State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) also require matching `Origin`, safe `Sec-Fetch-Site`, and the current rotated `X-CSRF-Token` header returned by `POST /auth/login` or `GET /auth/session`.
- **Standard error envelope:**
  ```json
  {
    "error": {
      "code": "validation_failed",
      "message": "Human-readable safe error summary."
    }
  }
  ```
- **HTTP status mapping:**
  - `400 bad_request`: Malformed JSON, invalid content type, unknown fields, or invalid query parameters.
  - `401 unauthenticated` / `invalid_credentials`: Missing, expired, or revoked session, or rejected login.
  - `403 forbidden` / `csrf_failed`: Missing role permission, disallowed `Origin` / `Sec-Fetch-Site`, or stale/missing CSRF token.
  - `404 not_found`: Resource does not exist or is hidden by record-level access control.
  - `409 conflict`: Invalid state transition, stale optimistic `version`, duplicate unique key, booking overlap, or conflicting retry payload.
  - `422 validation_failed`: Domain validation failure (dates, fixed-precision grams, LKR amounts, required reasons).
  - `429 too_many_requests`: Per-IP login rate limit exceeded.
  - `503 unavailable` / `not_ready`: Database or downstream service temporarily unavailable.
- **Idempotent Retries (`operationId`):** `POST /preparations/{id}/confirm-consumption` (returns `200` with `X-Idempotent-Replay: true` on replay) and `POST /invoices/{id}/receipts` (returns `201` on creation and `200` on identical replay).

## Module Design & Review Notes

Detailed design rationale, field examples, and historical review packets are preserved alongside the OpenAPI spec:

- [Shared API & Security Contract Draft](shared-contract.md) (`TASK-SET-04`)
- [AUTH-03 Session & Patient Access](auth-03-contract.md) · [AUTH-04 Login](auth-04-login.md) · [AUTH-04 Staff Administration](auth-04-staff.md)
- [Member B — Patients & Clinical](member-b-contract.md)
- [Member C — Scheduling](member-c-contract.md) · [Scheduling Booking Lookups](member-c-booking-lookups.md)
- [Member D — Inventory, Recipes & Preparations](member-d-contract.md)
- [Member E — Billing & Receipts](member-e-contract.md)
