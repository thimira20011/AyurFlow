# AyurFlow Frontend (Next.js App Router)

The frontend provides the role-gated staff workspace built with Next.js App Router, React 19, and TypeScript. All data reads and writes go through same-origin `/api/v1/*` requests proxied server-side to the Go API via `BACKEND_URL`; the frontend never accesses PostgreSQL directly.

## Toolchain Requirements

Exact versions are enforced via [`../.nvmrc`](../.nvmrc), [`package.json`](package.json), and `.npmrc` (`engine-strict=true`):

- **Node.js:** `22.23.2`
- **npm:** `10.9.8`

## Quick Start

From `frontend/`:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

`frontend/.env.local` sets only `BACKEND_URL` (default `http://127.0.0.1:8080`). Never place database credentials or secrets in frontend environment files.

## App Router Route Map

| Route | Roles Allowed | Purpose |
| --- | --- | --- |
| `/` | Public | Redirects / entry to staff sign-in |
| `/sign-in` | Public | Staff login form (`POST /api/v1/auth/login`) |
| `/sign-up` | Public | Administrator-managed access notice (no self-signup form) |
| `/workspace` | Any signed-in staff | Role-filtered staff landing workspace |
| `/dashboard` | Any signed-in staff | Redirects to staff workspace |
| `/reception` | `receptionist` | Reception desk landing with live today's `Asia/Colombo` session counts |
| `/patients` | `receptionist` | Patient search, registration, 3-attribute no-ID confirmation & demographic edits |
| `/clinical` | `clinician` | Consultation drafts, permanent signing & correction addenda |
| `/clinical/plans` | `clinician` | Ordered care pathway stages, readiness checklists & hold/resume/cancel decisions |
| `/scheduling` | `receptionist`, `therapist`, `clinician` | Rooms, availability windows, booking/rescheduling & assigned-therapist delivery |
| `/inventory` | `dispensary` | Botanical catalog, stock batches, flat recipes, snapshots, manual consumption & traceability |
| `/billing` | `billing`, `report_reader` | Draft/issued invoices, payment receipts & outstanding aging report (read-only for `report_reader`) |
| `/reports/inventory` | `dispensary`, `report_reader` | Read-only stock balances, on-demand per-item availability & bidirectional traceability |
| `/administration` | `administrator` | Staff account creation, role updates & inline-confirmed disabling |
| `/administration/clinical-assignments` | `administrator` | Grant and revoke clinician-to-patient assignments |
| `/patients/preview`, `/clinical/preview`, `/inventory/preview` | Development only (`404` outside dev) | Synthetic UI preview sandboxes (no backend calls) |

Global error and missing-route boundaries live in [`src/app/error.tsx`](src/app/error.tsx) and [`src/app/not-found.tsx`](src/app/not-found.tsx).

## Architecture & Key Conventions

- **Session & CSRF Coordination (`src/lib/api-client.ts`, `src/features/administration/session.tsx`):**
  - `StaffSessionProvider` holds the active session across protected screens and exposes `useStaffSession()`.
  - `apiGet` and `apiMutation` apply a 15-second request timeout, automatically obtain/send the rotated `X-CSRF-Token`, emit `sessionExpiredEvent` on `401`, and never auto-retry ambiguous mutations.
  - `isMutationInFlight()` prevents `window.focus` session refreshes from rotating the CSRF token while a write is in flight.
- **Retry-Safe Operations:** Dispensary consumption and billing receipt workflows preserve client-generated UUID `operationId`s across network errors and tab switches so manual retries never double-deduct stock or double-post payments.
- **Security Headers (`next.config.ts`):** Sets `poweredByHeader: false`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and Content-Security-Policy.
- **Accessibility, Localization & Performance:**
  - All timestamps render in `Asia/Colombo`; currency uses exact integer LKR minor units (`src/lib/format.ts`, `src/features/billing/money.ts`); botanical quantities use exact `0.001 g` milligram math (`src/features/inventory/scaling.ts`).
  - Layouts are verified at `1024×768` and `1366×768` with zero horizontal overflow, visible 3px keyboard focus outlines, skip links (`<main id="main" data-skip-target>`), accessible modal dialogs (`StaffDialog`), inline destructive confirmations (no `window.confirm`), and Sinhala/Tamil font stacks (`Noto Sans Sinhala`, `Noto Sans Tamil`).

## Scripts & Testing

Run from `frontend/`:

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint (`eslint-config-next`) |
| `npm run test` | Node unit tests (`tests/*.test.mjs`: API client, LKR/date formatting, clinical validation, inventory scaling, QA-01 invariants) |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run build` | Production Next.js build (`BACKEND_URL=http://127.0.0.1:8080`) |
| `npm run test:browser` | 72 Playwright Chromium tests with mocked API responses (auth, billing, inventory, scheduling, reports, keyboard/Unicode accessibility) |
| `npm run test:fullstack` | 27 end-to-end Playwright HTTPS tests against live Go API + migrated PostgreSQL (see [`tests/fullstack/README.md`](tests/fullstack/README.md)) |
