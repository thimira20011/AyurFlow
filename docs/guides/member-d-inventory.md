# Dispensary, inventory and preparation staff guide

Owner: Member D (`K. I. R. Perera`, `22FIS0506`). Reviewer: Member E (with F/A assembly for `TASK-OPS-03`). SRS: `INV-01`–`04`, `PRE-01`–`06`, `REP-01`, `ADM-01`, `AUD-01`–`02`. This guide covers day-to-day dispensary operations, outage/retry recovery, and the manual `AT08`–`AT11` acceptance walkthrough using synthetic data only.

## Roles and screen access

| Screen / route | Permitted roles | Capabilities |
| --- | --- | --- |
| **Inventory & Preparations** (`/inventory`) | `dispensary` only | Register/deactivate botanical items, receive/block batches, create/edit flat recipes, save preparation snapshots, manually allocate eligible batches, confirm actual consumption, and trace confirmed usage. |
| **Stock & Traceability Report** (`/reports/inventory`) | `dispensary`, `report_reader` | Read-only stock balances (with eligibility filter and batch pagination) and bidirectional confirmed-use traceability (with cursor pagination). Omits write controls and internal block reasons. |

- `administrator` alone, `receptionist`, `therapist`, `billing`, and `clinician` cannot open `/inventory` or mutate stock.
- An assigned `clinician` can read reverse patient-to-batch confirmed consumption history via the backend API for their explicitly assigned patients only; clinical consultation note text is never exposed in dispensary or report views (`IAM-04`).

## Fixed rules dispensary staff must remember

1. **Fixed-precision grams (`0.001 g`)**: Enter positive gram amounts with at most 3 decimal places (e.g., `20.000`, `37.5`, `3.333`). Zero, negative numbers, and 4+ decimal places are rejected.
2. **Asia/Colombo expiry & eligibility (`INV-02`–`03`)**:
   - **Eligible**: Unblocked, `remaining > 0`, has a recorded expiry date, and `clinic_date <= expires_at` (inclusive on the expiry date in `Asia/Colombo`).
   - **Blocked**: Excluded immediately after blocking with a mandatory audited reason.
   - **Expired**: Excluded once the `Asia/Colombo` clinic date passes `expires_at`.
   - **Unknown Expiry**: Batches received without an expiry date are **not consumable** (SRS §8 gate rule).
3. **No FEFO or stock reservations (`PRE-03`–`04`)**:
   - Saving a preparation snapshot **never reserves or deducts stock**.
   - Staff always select eligible batches manually when confirming actual consumption.
4. **Immutable history (`PRE-02`, `PRE-05`, `ADM-01`)**:
   - Editing a recipe or deactivating a botanical item never alters previously saved preparation snapshots or past batch records.
   - Confirmed consumption is append-only and cannot be edited or deleted.

## Manual `AT08`–`AT11` walkthrough (synthetic data)

Start a local or isolated HTTPS synthetic instance with migrations applied through `000017_invoice_patient_reference.up.sql` (see [`deploy/README.md`](../../deploy/README.md) or [`frontend/tests/fullstack/README.md`](../../frontend/tests/fullstack/README.md)). You need `dispensary`, `report_reader`, `administrator`-only, and `receptionist` / `clinician` / `therapist` accounts (to prepare one active patient with an approved stage and started therapy session).

| Step | Screen / Role | Action | Expected result |
| --- | --- | --- | --- |
| 1 (`AT08`) | `/inventory` (`dispensary`) — Tab **01 · Items & Stock Batches** | Register two botanical items (e.g., `BOT-ASHWA-001`, `BOT-GUDU-002`). Receive an eligible Ashwagandha batch (`1000.000 g`), a second eligible batch (`500.000 g`), an expired batch (`250.000 g`), an unknown-expiry batch (`200.000 g`, blank expiry), and an eligible Guduchi batch (`400.000 g`). | Summary cards separate `Consumable Stock (Eligible)` (`1900.000 g`) from `Expired` (`250.000 g`) and `Unknown Expiry` (`200.000 g`). |
| 2 (`AT08`) | `/inventory` (`dispensary`) — Tab **01** | Receive a `300.000 g` Ashwagandha batch, then select it in **Block Stock Batch**, enter a nonblank reason (`Seal damaged during inspection`), and click **Block Selected Batch**. | Status changes to `Blocked`, `Blocked Stock` increases by `300.000 g`, and the batch disappears when toggling **Eligible batches only**. |
| 3 (`AT09`) | `/inventory` (`dispensary`) — Tab **02 · Flat Recipes & Snapshot** | Create a flat recipe (`Base yield = 100.000 g`, `20.000 g` Ashwagandha + `15.000 g` Guduchi). Select the recipe in **Save a preparation snapshot**, enter your synthetic Patient ID and started Session ID, and enter `Target yield = 250.000`. | Live **Scaled ingredient preview** displays `50.000 g` Ashwagandha and `37.500 g` Guduchi (Round Half Up at `0.001 g`). |
| 4 (`AT09`) | `/inventory` (`dispensary`) — Tab **02** | Click **Save immutable snapshot**. Edit the recipe's Ashwagandha base quantity to `35.000 g` and save version `v2`. Switch back to Tab **01**. | Snapshot summary shows **`Prepared · No Stock Deducted`** (`Recipe v1`, `50.000 g` & `37.500 g`). All batch `remainingGrams` remain untouched, and editing the recipe to `v2` does not alter the saved snapshot. |
| 5 (`AT10`) | `/inventory` (`dispensary`) — Tab **03 · Prepared vs. Consumed** | Load preparations for the patient and select the saved snapshot. Allocate `30.000 g` from Batch A, `20.000 g` from Batch B, and `37.500 g` from Guduchi Batch. Note the read-only **Operation ID**, then click **Confirm actual consumption**. | **Allocation reconciliation** shows `Matched` for both ingredients. Confirmation transitions the badge to **`Consumed · Stock Deducted`**, displays the committed `Operation ID` and **Recorded batch consumptions**, and reduces batch balances to `970.000 g`, `480.000 g`, and `362.500 g`. |
| 6 (`AT11`) | `/inventory` (`dispensary`) — Tab **04 · Bidirectional Traceability** | Trace Batch A (`Batch → patients`) and the synthetic Patient ID (`Patient → batches`). Save a second unconsumed preparation for the same patient and re-run the patient trace. | Batch A shows `30.000 g` linked to the patient/session/preparation. Patient trace shows the 3 confirmed batches and **excludes** the unconsumed `"prepared"` snapshot. If more than one page exists, click **Load next trace page**. |
| 7 (`AT11`) | `/reports/inventory` (`report_reader`) | Sign in as `report_reader` and open **Stock and traceability report** from `/workspace`. Browse stock totals, toggle **Eligible batches only**, and trace Batch A. Attempt to open `/inventory` directly. | Stock balances and confirmed trace results load cleanly with **zero write controls** and no internal block reasons. Direct `/inventory` access is denied. |
| 8 (`AT08`/`AT11`) | `/inventory` (`administrator`-only) | Sign in as an `administrator`-only account and open `/inventory` directly. | Access is denied (`administrator` alone has no dispensary stock permission). |

## Outage and network-interruption recovery (`PRE-05`, `AT10`)

- **If a network interruption occurs while clicking _Confirm actual consumption_:**
  1. **Do not reload the page immediately.** Keep the same open form — its **Operation ID** stays fixed automatically.
  2. Click **Confirm actual consumption** again with the exact same allocations.
  3. If the first attempt had already committed on the server, AyurFlow recognizes the `Operation ID` + payload fingerprint and returns the original confirmation (`200 OK`, `X-Idempotent-Replay: true`) with **zero additional stock deduction**.
  4. If the page was closed or reloaded before retrying, load the patient's preparations on Tab **03** and inspect the preparation's status (`Prepared` vs `Consumed`) and recorded batch consumptions **before** starting any new confirmation.
- **Discrepancies after confirmation:** Because confirmed consumption is immutable, never attempt direct database edits. Record physical stock discrepancies according to the clinic dispensary procedure once ratified under `DEC03` ([`docs/inventory-rules-review.md`](../inventory-rules-review.md)).

## Automated checks

- **Backend real-PostgreSQL & HTTP checks** (from `backend/` with a disposable `TEST_DATABASE_URL`):
  ```bash
  go test -race -tags=integration -shuffle=on -count=1 ./internal/inventory ./internal/transport/http
  ```
- **Frontend unit & browser checks** (from `frontend/`):
  ```bash
  npm test
  npm run test:browser -- inventory-screens.spec.ts report-navigation.spec.ts
  npm run test:fullstack -- member-d-inventory.spec.ts qa02-reports.spec.ts patient-to-receipt.spec.ts
  ```
