# AyurFlow task board

This is the single tracking board for the 64 tasks in the *AyurFlow Team task plan* (1 October 2026). Weeks are relative to implementation kickoff. Task IDs are delivery work; SRS requirement IDs and AT IDs are separate. [Member A's checklist](member-a-tasks.md) gives the detailed order for A's work, and [the implementation plan](implementation-plan.md) gives the sprint gates.

## Assignment and status rules

**Assignments and reviewers still need team confirmation.** THIMIRA has identified as Member A and lead developer. Record the outstanding names and confirm the accountable person and reviewer for each task. Clinic review for DEC01–06/08 and UAT needs a separately named reviewer. `TASK-SET-01` remains in progress. [Member C's checklist](member-c-tasks.md)

| Slot | Confirmed name | Primary area | Peer reviewer |
| --- | --- | --- | --- |
| A | THIMIRA | Shared API, auth, audit, deployment | F |
| B | Name pending | Patients and clinical workflow | C |
| C | Name pending | Scheduling and session delivery | B |
| D | K. I. R. Perera (`22FIS0506`) | Inventory and preparation | E |
| E | Pending | Billing | D |
| F | Pending | Shared UI, integration and UAT | A |
| Team lead | THIMIRA (lead developer) | Formal clinic/institution coordination | Pending |

Status values: **Pending** = not started; **In progress** = work underway but completion evidence/review missing; **In review** = implementation and evidence ready for the named reviewer; **Done** = stated completion check, dependency integration and review passed; **Blocked** = named decision or external dependency prevents progress. Replace `—` in the Evidence column with a PR, test record, decision or review link. An owner slot alone does not make a task done.

## 1. Requirements and shared contracts (weeks 1–2)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-SET-01 | Named assignments, one board, sprint reviews | A coordinates | F | In progress | This board; names/reviews pending |
| TASK-SET-02 | Clinic identity, patient fields, access, pathway | B | C; clinic review | Done | `member-b/confirm-clinic-rules`; interim rules and DEC01–02 open owners/gates recorded. Clinic approval remains a separate UAT gate. |
| TASK-SET-03 | Availability, recipe/expiry and billing examples | C coordinates D/E | B; clinic review | In progress | D's [DEC03 inventory/recipe/expiry review record](inventory-rules-review.md) and [AT08–11 examples](qa/member-d-examples.md) on `member-d/task-set-03-inventory-rules`, plus E's [DEC04 billing review record](billing-rules-review.md); C availability examples and clinic review pending |
| TASK-SET-04 | IDs, units, errors, sessions and retry conventions | A | F; all owners review | Pending | — |
| TASK-SET-05 | Working repo, migrations, synthetic seed and checks | A | F | In progress | Scaffold exists; member startup pending |
| TASK-SET-06 | Shared schema and OpenAPI module boundaries | A coordinates B–E | F; all owners review | In progress | B's [patient/clinical draft](api/member-b-contract.md), C's [source-verified scheduling draft](api/member-c-contract.md) on `codex/member-c-scheduling-contract`, D's [inventory/preparation draft](api/member-d-contract.md) on `member-d/task-set-06-inventory-contract`, and E's [billing draft](api/member-e-contract.md); C's authored contribution is ready for B/A/D/F review; shared review and final migration sequence pending |

## 2. UI and interaction design (weeks 1–6)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-UI-01 | Role-based navigation and screen access | F | A; all owners review | In progress | Member B shared-workspace implementation on `member-b/shared-workspace-ui`; reception entry now links to the protected patient flow on `member-b/reception-live-entry`. F/A review and integrated acceptance remain. |
| TASK-UI-02 | Patient, consultation and plan wireframes | F with B | A | Done | [Wireframes and handoff](ui/member-b-clinical-wireframes.md) merged in [PR #33](https://github.com/thimira20011/AyurFlow/pull/33); collaborator approval and B-confirmed team review. DEC02/08 still gate affected clinical implementation/UAT. |
| TASK-UI-03 | Availability, booking and therapist wireframes | F with C | A | Pending | — |
| TASK-UI-04 | Batch, recipe, preparation and traceability wireframes | F with D | A | In review | [Wireframes and interaction contract](ui/member-d-inventory-wireframes.md) ([HTML](ui/member-d-inventory-wireframes.html)) and dev-only preview (`/inventory/preview`) on `member-d/task-ui-04-inventory-wireframes`; F/A/E review pending |
| TASK-UI-05 | Invoice, receipt, balance and admin wireframes | F with E/A | A | Pending | — |
| TASK-UI-06 | Shared layout, forms, tables and error components | F | A | In review | [Shared shell](ui/shared-workspace-implementation.md) and [reusable patterns with module examples](ui/shared-staff-patterns.md); applied in scheduling, inventory and billing. Member A review pending. |
| TASK-UI-07 | Keyboard, viewport and Unicode checks | F; owners fix screens | A | In review | [Member F fixes and browser checks at both viewports](evidence/member-f-ui-07-2026-11-16.md). |

## 3. Authentication and administration (weeks 1–3)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-AUTH-01 | Account/role/session schema and Argon2id | A | F | In review | `codex/auth-01-password-seed` (`8277cc7`); Go checks pass; PostgreSQL seed proof and F review pending |
| TASK-AUTH-02 | Login, logout, expiry, revocation, throttling | A | F | In review | Merged PR #12; [PostgreSQL CI passed](https://github.com/thimira20011/AyurFlow/actions/runs/39788040138); DEC07/F/full AT01 pending |
| TASK-AUTH-03 | Backend role/record checks, cookies and CSRF | A | F | In review | Shared authorization merged. Module policy and independent acceptance tracked in [AUTH-06](auth-06-verification.md) and [QA-04](audits/qa-04-permissions.md). |
| TASK-AUTH-04 | Login, account/role screens and disabling | A with F | F | In review | PRs #30 and #31 merged. Recovery policy, reviewer and AT01 acceptance remain open. [Staff contract](api/auth-04-staff.md) |
| TASK-AUTH-05 | Transactional audit and restricted retrieval | A | F | In review | `codex/auth-05-audit`; [PostgreSQL/race CI passed](https://github.com/thimira20011/AyurFlow/actions/runs/39791162419); AUTH-03/module integration/F/full AT13 pending |
| TASK-AUTH-06 | AT01 identity/access and safe-log verification | A | F | In progress | PR #87 added trusted HTTPS checks. The 20 November read-only database inspection verified 11 expected staff events and metadata. Deployed absolute expiry, hosting logs, release evidence, final policy and reviewer acceptance remain open. [Evidence](evidence/member-a-auth-06-deployed-2026-11-13.md) |

## 4. Patients and consultations (weeks 1–4)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-PAT-01 | Patient schema and identifier rules | B | C | In progress | [PR #57](https://github.com/thimira20011/AyurFlow/pull/57) merged matching rules; [PR #63](https://github.com/thimira20011/AyurFlow/pull/63) adds passing [AT02 browser evidence](evidence/member-b-at02-at03-cln05-2026-11-04.md); signed DEC02 source and C review pending |
| TASK-PAT-02 | Registration, search and audited updates | B | C | In progress | PR #57 merged postal fallback and audited updates; PR #63 real protected AT02 browser journey passed; C acceptance review pending |
| TASK-PAT-03 | Registration, search and detail screens | B | C | In progress | PR #57 integrated screens; PR #63 real browser journey passed; [Living Heritage frame alignment](evidence/member-b-figma-alignment-2026-11-04.md) on the Member B follow-up branch; C/F review pending |
| TASK-CON-01 | Consultation/addendum schema and drafts | B | C | In progress | PR #57 merged protected draft and assignment flow; PR #63 real AT03 browser journey passed; C review pending |
| TASK-CON-02 | Signing, immutable text and dated addenda | B | C | In progress | PR #57 merged signing/addenda; PR #63 real browser journey and prior PostgreSQL race checks passed; C review pending |
| TASK-CON-03 | Consultation editor, sign and history UI | B | C | In progress | PR #57 integrated editor; PR #63 real protected AT03 browser journey passed; [Living Heritage frame alignment](evidence/member-b-figma-alignment-2026-11-04.md) on the follow-up branch; C/F review pending |
| TASK-CON-04 | AT02–03 patient/consultation verification | B | C | In progress | [Protected PostgreSQL races](https://github.com/thimira20011/AyurFlow/actions/runs/41236381647) and [real AT02–03 browser evidence](evidence/member-b-at02-at03-cln05-2026-11-04.md) passed; C acceptance review and signed DEC02 source pending |

## 5. Clinical plans and approvals (weeks 3–4)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-CLN-01 | One pathway and ordered plan/stage schema | B | C | In progress | PR #57 merged fixed pathway and PostgreSQL guards; signed DEC02 source and C review pending |
| TASK-CLN-02 | Plan, approval and guarded advancement | B | C | In progress | PR #57 merged protected decisions; C/D completion adapters, AT04 and C review pending |
| TASK-CLN-03 | Hold, resume, cancel and history | B with C | C | In progress | PR #57 merged reasoned transitions; C future-session cancellation adapter and AT05 pending |
| TASK-CLN-04 | Shared clearance and plan/start concurrency | B with C | C | In progress | PR #57 merged B's transactional clearance hook and race test; C session-start join pending |
| TASK-CLN-05 | Plan timeline and clinician actions UI | B | C | In progress | [PR #63](https://github.com/thimira20011/AyurFlow/pull/63) clinician browser case and all updated CI jobs passed; [revised 1366/1024 Living Heritage comparison](evidence/member-b-figma-alignment-2026-11-04.md) awaits C/F review |
| TASK-CLN-06 | AT04–05 transition verification | B | C; clinic examples | In progress | PR #57 PostgreSQL lifecycle and HTTP tests passed; C/D joins and integrated AT04–05 pending |

## 6. Scheduling and session delivery (weeks 2–4)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-SCH-01 | Rooms, availability, sessions and allocation schema | C | B | In progress | Existing schema inspected and executed resource/link cases consolidated in the [technical matrix](evidence/member-c-acceptance-matrix-2026-11-30.md). B review and formal AT06 acceptance remain pending. |
| TASK-SCH-02 | Availability changes with conflict protection | C | B | In progress | [Controlled availability-versus-booking cases](evidence/member-c-availability-booking-2026-11-23.md) on `codex/member-c-availability-booking-races` exercise room/therapist edits in both lock orderings, retained coverage and mutation audit counts. Existing implementation is under verification; integrated AT06 and B review remain open |
| TASK-SCH-03 | Booking and atomic rescheduling | C | B | In progress | [Atomic reschedule verification](evidence/member-c-reschedule-integrity-2026-11-24.md) on `codex/member-c-reschedule-integrity`: independent resource conflicts, unavailable slots and competing same-version edits; B review and full AT06 remain open. |
| TASK-SCH-05 | Booking/availability/therapist screens | C | B | In progress | [Figma-referenced recovery interface and browser evidence](evidence/member-c-scheduling-recovery-ui-2026-11-27.md): loading/empty/error states, stale-date rejection, preserved drafts and read-only retry. [Patient search/selection slice](evidence/member-c-booking-patient-selection-2026-11-29.md) adds protected patient name/code selection and patient-change reference clearing. [Minimal lookup implementation](evidence/member-c-booking-lookups-2026-11-29.md) adds protected paged stage/therapist choices under explicit synthetic authorization. A/B/F review and full AT06/07/15 remain open. |
| TASK-SCH-04 | Start, observations, completion and cancellation | C with B | B | In progress | [Controlled start/hold/cancel and rollback cases](evidence/member-c-session-clearance-2026-11-24.md) on `codex/member-c-session-clearance-races`, using real scheduling/clinical services and the production cancellation adapter. [Protected delivery API verification](evidence/member-c-delivery-api-2026-11-27.md) adds real auth/CSRF, role/record access, lifecycle, Unicode and privacy assertions. Execution attached in PR; B review and full AT07 remain open. |
| TASK-SCH-06 | AT06–07 overlap and clearance verification | C | B | In progress | [Independent resource booking cases](evidence/member-c-booking-resources-2026-11-12.md) on `codex/member-c-booking-race-tests` cover room-only/therapist-only races, separate-resource concurrency, adjacent boundaries and booking/audit consistency. CI results, remaining integrated AT06–07 cases and B review required |

## 7. Inventory and preparation (weeks 2–6)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-INV-01 | Botanical batches, receipt, block, eligibility | D | E | In review | `member-d/task-inv-01-batches-eligibility`; migration `000014_inventory_batches.up.sql`, fixed-precision gram (`0.001 g`) catalog/batch service, `Asia/Colombo` expiry/block eligibility, transactional audit events, `/api/v1/inventory/*` routes, `/inventory` UI, and PostgreSQL `AT08` integration tests passing; E review and DEC03 clinic review pending |
| TASK-INV-02 | Flat recipes and scaled ingredients | D | E | In review | `member-d/task-inv-02-flat-recipes-scaling`; migration `000016_preparations.up.sql`, flat active-botanical recipe validation (`ErrConflict` on deactivated items, ascending `FOR SHARE` locks, optimistic `version` check), exact `0.001 g` Round Half Up `ScaleIngredientGrams`, transactional `recipe.created`/`recipe.updated` audits, `/api/v1/recipes*` HTTP tests, live frontend scaling preview (`scaling.ts`), and real PostgreSQL `D-PRE-01`/`D-PRE-02`/`AT09` integration tests passing; E peer review and DEC03 clinic review pending |
| TASK-INV-03 | Immutable saved preparation snapshots | D | E | In review | `member-d/task-inv-03-preparation-snapshots`; `SavePreparation` / `GetPreparation` / `ListPreparationsFiltered` (`patientId`, `sessionId`, `status`), zero stock deduction/reservation (`PRE-03`), `preparation.created` transactional audit, PostgreSQL `protect_preparation_history` trigger verification, HTTP route tests, immediate UI snapshot summary (`Prepared · No Stock Deducted`), and real PostgreSQL `AT09` immutability integration tests passing; E peer review and DEC03 clinic review pending |
| TASK-INV-04 | Manual batch allocation and atomic consumption | D | E | In review | `member-d/task-inv-04-manual-allocation-consumption`; `CanonicalizeConsumptionAllocations` (`batch_id ASC` lock order), atomic multi-batch `ConfirmConsumption` with `Asia/Colombo` eligibility recheck & exact snapshot reconciliation, unit/HTTP tests, real PostgreSQL `D-CON-01`/`D-CON-03`/`D-CON-05`/`D-CON-06` rollback & reverse-order deadlock/race tests passing, and frontend `BigInt` `reconcileAllocations` preview; E peer review and DEC03 clinic review pending |
| TASK-INV-05 | Unique confirmation and safe retries | D | E | In review | `member-d/task-inv-05-unique-confirmation-retries`; `X-Idempotent-Replay: true` on `200 OK` replay, `pg_advisory_xact_lock` + canonical payload SHA-256 fingerprint, HTTP replay tests, real PostgreSQL `D-CON-02`/`D-CON-04` sequential & concurrent same-/distinct-`operationId` race tests and failed-attempt rollback recovery passing, and UI fixed-`operationId` retry clarity; E peer review and DEC03/07 review pending |
| TASK-INV-06 | Actual traceability and stock queries | D | E | In review | `member-d/task-inv-06-traceability-stock-reports`; keyset cursor pagination (`TraceBatchPage`/`TracePatientPage`, `?limit=&cursor=` → `nextCursor`) resolving the QA-02 100-row trace handoff, `GET /api/v1/reports/inventory/stock?itemId=` (`consumableGrams`/`blockedGrams`/`expiredGrams`/`unknownExpiryGrams` per item & totals), HTTP route tests, `InventoryTrace` next-page navigation, and real PostgreSQL `D-TRC-01`/`D-TRC-02`/`D-TRC-03` integration tests passing; E/A/F review and DEC03/05 review pending |
| TASK-INV-07 | Batch/recipe/preparation/traceability screens | D | E | In review | `member-d/task-inv-07-inventory-screens`; live `/inventory` Screens 01–04 (`StatusBadge` separation of `Prepared · No Stock Deducted` vs `Consumed · Stock Deducted`, client-side `0.001 g` validation, `BigInt` scaling preview & manual split-batch reconciliation, fixed-`operationId` safe retry, cursor-paginated `InventoryTrace`), read-only `/reports/inventory`, and Playwright browser suite (`frontend/tests/browser/inventory-screens.spec.ts`) covering Screens 01–04 and `1366×768`/`1024×768` viewports; E/F review and CI browser pass pending |
| TASK-INV-08 | AT08–11 inventory/preparation verification | D | E | In review | `member-d/task-inv-08-at08-at11-verification`; [AT08–AT11 verification matrix](evidence/member-d-at08-at11-2026-12-05.md), real full-stack Playwright suite (`frontend/tests/fullstack/member-d-inventory.spec.ts`), and local Go 1.27.4/PostgreSQL 18.6 integration (`17/17`), HTTP (`5/5`), and frontend (`23/23` unit + build) passes recorded; CI `auth-browser` pass, E peer review, and DEC03 clinic review pending |

## 8. Invoicing and receipts (weeks 2–6)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-BILL-01 | Invoice/receipt schema and integer LKR | E | D | In review | Merged in PR #17; migration `000004_billing.up.sql` live in `dev` |
| TASK-BILL-02 | Draft editing and atomic invoice issue | E | D | In review | `member-e/task-bill-02-invoice-lifecycle`; routes wired under `RequireSession` in `router.go`, atomic issue, item lines, role checks, frontend workspace, DEC04 review record; Go & Next.js test suites pass |
| TASK-BILL-03 | Direct receipts, deposits and balance | E | D | In review | `member-e/task-bill-03-receipts-balance`; direct receipts, labelled bank deposits, derived balance, overpayment conflict guard, idempotent operation ID, HTTP routes (`/api/v1/invoices/:id/receipts`, `/api/v1/invoices/:id/balance`), transaction audit logging, and Go & Next.js test suites passing |
| TASK-BILL-04 | Unique receipt operations and concurrency | E | D | In review | `member-e/task-bill-04-receipt-concurrency`; HTTP 200 OK on idempotent replay vs 201 Created on new receipt; concurrent race serialization via pg_advisory_xact_lock + FOR UPDATE locks; overpayment overflow guard; Go test suite passing |
| TASK-BILL-05 | Invoice editor, issued view, receipt/history UI | E | D | In progress | `member-e/task-bill-05-billing-ui`; exact LKR input, per-invoice balance/history, and same-operation receipt retry. [Verification record](testing.md#task-bill-05-billing-ui-verification); live PostgreSQL browser evidence and D review pending. |
| TASK-BILL-06 | Outstanding report and AT12 verification | E | D | In progress | Report API and staff navigation; [billing walkthrough](guides/member-e-billing.md), D review and DEC04 acceptance pending. |

## 9. Reports and integrated testing (weeks 5–8)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-QA-01 | Requirement/test checklist and synthetic journey data | F; all owners supply examples | A | In progress | [Linked patient-to-receipt fixture](qa/patient-to-receipt-fixture.md) reuses B's [clinical examples](qa/member-b-examples.md) and D's [inventory examples](qa/member-d-examples.md). Full requirements checklist and A review pending. |
| TASK-QA-02 | Authorized report navigation | F with D/E; A checks access | A | In progress | Merged F report navigation; A adds real HTTP/browser role checks and PostgreSQL trace/filter regressions on `codex/qa-02-report-access`. [Review, evidence and D/E/F handoffs](audits/qa-02-report-access.md); independent review and full AT11/13 acceptance remain. |
| TASK-QA-03 | Patient-to-receipt walkthrough | F; owners fix modules | A | In progress | The linked synthetic journey passed over the real API and disposable PostgreSQL. F coordinates the staff walkthrough. [Execution evidence](evidence/member-a-acceptance-review-2026-11-22.md#qa-03-automated-journey) |
| TASK-QA-04 | Critical audit and permission sweep | A with F | F | In progress | `codex/qa-04-permissions-audit` restricts reception observation access and adds PostgreSQL audit-failure regressions. [Review findings and evidence](audits/qa-04-permissions.md). F and module-owner review, open findings and full AT13 remain. |
| TASK-QA-05 | Performance and viewport/keyboard evidence | F; A supports host | A | In progress | [Isolated AT14 baseline and pilot follow-up](evidence/member-a-at14-2026-11-26.md) |
| TASK-QA-06 | Clinic UAT, triage and acceptance record | F; owners attend | A; clinic review | Pending | — |

## 10. Deployment and handover (weeks 1–10)

| Task | Deliverable | Owner slot | Peer reviewer | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| TASK-OPS-01 | Compose, configuration, HTTPS and pilot deployment | A | F | Pending | — |
| TASK-OPS-02 | Encrypted daily backup and isolated restore | A | F; clinic operations review | In progress | Actual off-host four-category recovery verified on 15 November. Private backup helpers synchronized and tested on 20 November. Operator confirmations, budget, independent review and staff walkthrough remain open. [Evidence](evidence/member-a-ops-02-recovery-2026-11-15.md) |
| TASK-OPS-03 | Usage, outage, API/setup and migration guides | F assembles; each owner writes module | A | In progress | [Assembled staff and operator walkthrough](operations.md#ops-03-walkthrough-and-handover), [administration guide](guides/member-a-administration.md) and D's [dispensary/inventory guide](guides/member-d-inventory.md) available. Named-member rehearsal and independent review pending. |
| TASK-OPS-04 | Clean startup, migrations, seed and restart | A with F | F | In progress | `codex/ops-04-clean-start`; [isolated pilot-image verification](../deploy/verification/README.md) and [execution record](testing.md#task-ops-04-clean-startup-and-persistence-7-november-2026). Independent walkthrough/review and full AT17 remain open. |
| TASK-OPS-05 | Data authorization, custody and support decisions | Team lead; A handles operations | Clinic/institution | Pending | — |
| TASK-OPS-06 | Training, release and handover | F; all owners teach modules | A; clinic recipient | Pending | C's [synthetic scheduling demonstration script](qa/member-c-scheduling-demo.md) is prepared. Named-member rehearsal, training delivery, review and recipient handover remain open. |

## Review rhythm

1. **At kickoff:** fill confirmed names, assign the team lead and external reviewers, and record the implementation kickoff date. Recheck every row with its accountable person and reviewer.
2. **Weekly integration review:** each owner shows changed behavior, contract/migration changes, dependencies, test evidence and blockers. Update row status and evidence. Record DEC01–08 decisions in [decisions.md](decisions.md), with decision maker and date.
3. **Every two-week sprint boundary:** demonstrate the exit check in [team-plan.md](team-plan.md), record accepted/failed AT cases in [testing.md](testing.md), and triage defects. A task is Done only after its stated check, integrated dependency and independent review pass.
4. **Before a PR:** link the branch/PR and check output to the row. The user reviews and opens PRs manually; a pushed branch is not a merged or accepted task.
