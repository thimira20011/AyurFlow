# Inventory and preparation UI

Owner: Member D (`K. I. R. Perera`) with Member F. Reviewer: Member E / Member A. SRS: `INV-01`–`04`, `PRE-01`–`06`, `REP-01`.

## Implemented in `TASK-UI-04`, `TASK-INV-01`–`07`

- [`inventory-workspace.tsx`](inventory-workspace.tsx) and [`inventory-workspace.module.css`](inventory-workspace.module.css):
  - **Screen 01 (`AT08` — Connected to live `/api/v1/inventory/*` in `/inventory`)**: Botanical item registration (`POST /api/v1/inventory/items`), item deactivation (`POST /api/v1/inventory/items/:itemId/deactivate`), batch receipt in fixed-precision grams (`POST /api/v1/inventory/batches`), batch blocking with mandatory reason (`POST /api/v1/inventory/batches/:batchId/block`), and manual selection batch registry (`GET /api/v1/inventory/batches`) showing `Eligible`, `Blocked · Ineligible`, `Expired · Ineligible`, and `Unknown Expiry · Not Consumable` badges alongside summary totals evaluated in `Asia/Colombo`.
  - **Screens 02–03 ([`inventory-live-workflows.tsx`](inventory-live-workflows.tsx), [`scaling.ts`](scaling.ts) — `AT09`–`AT10`)**: Live flat recipe editing with client-side `0.001 g` validation, exact `BigInt` Round Half Up scaling preview, immutable saved preparation snapshots visually marked `Prepared · No Stock Deducted` vs `Consumed · Stock Deducted` (`StatusBadge`), manual split-batch allocation with live `reconcileAllocations` status, fixed-`operationId` safe retry preservation across transient errors, and post-confirmation recorded batch consumptions `<TableRegion>`. No FEFO or stock-reservation controls exist.
  - **Screen 04 ([`inventory-trace.tsx`](inventory-trace.tsx) — `AT11`)**: Bidirectional confirmed-use traceability (Batch → Patients and Patient → Batches) with bounded keyset cursor pagination (`Load next trace page`) preserving keyboard Tab focus order.
- Protected route [`/inventory`](../../app/inventory/page.tsx) wrapped in `HeritageShell` (`section="Inventory"`), plus development preview route [`/inventory/preview`](../../app/inventory/preview/page.tsx).
- Automated UI verification: [`frontend/tests/inventory-scaling.test.mjs`](../../../tests/inventory-scaling.test.mjs) (`BigInt` scaling & reconciliation) and [`frontend/tests/browser/inventory-screens.spec.ts`](../../../tests/browser/inventory-screens.spec.ts) covering Screens 01–04, safe retry `operationId` preservation, trace cursor pagination, and `1366×768` / `1024×768` viewport fit.

## TASK-QA-02 read-only inventory report

The Reports workspace links to [Stock and traceability report](../../app/reports/inventory/page.tsx). Report readers and dispensary staff can browse stock balances with server-side eligibility filtering and pagination, then trace confirmed use for a batch ID or patient ID with cursor pagination (`Load next trace page`). The report uses the existing role-checked reads and omits write controls and stock block reasons. Only dispensary staff can open the separate `/inventory` workspace.
