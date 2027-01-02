# Member C step-by-step task list

Prepared 12 November 2026. The current user confirmed they are **Member C**; personal name is pending. Target: end of November 2026 (provisional; confirm the exact submission date and assessment requirements). C owns scheduling and therapist delivery; **B reviews C**, and C reviews B's patient/clinical work. A supports shared security/contracts, D owns preparation evidence, and F supports shared UI and integration.

This is an execution checklist, not an acceptance claim. Unchecked items require verification even where code exists. Do not attribute existing code to C without contribution evidence. Record your own reviews, fixes, tests and documentation.

## Branch, PR and completion policy

Latest branch refresh: [2 January 2027 update and recent changes](member-c-update-2027-01-02.md). PRs #109–111 are now merged; their earlier open-status notes are historical. The updated baseline includes later security, migration, inventory and documentation changes through dev `f36c476`.

- Create a separate task-focused branch for each change set; push it and open a PR targeting `dev` when access permits.
- All required tests must pass before merging into `dev`. Skipped or unavailable tests do not count as passed. Leave PRs open for review; do not bypass failing checks.
- Tick completed checklist items with evidence. Mark a full task Done only after its integration and required independent review pass.

## Execution status — 30 November 2026

Current status is reconciled in the [30 November technical acceptance matrix](evidence/member-c-acceptance-matrix-2026-11-30.md). Checked source/automated subtasks do not mean named-member review or clinic acceptance. Historical local setup blockers below remain distinct from later executed CI evidence.

## Progress — 30 November 2026: independent closeout work

- [x] Supply reusable [SET-03/QA-01 scheduling cases](qa/member-c-examples.md) and consolidate actual expected/actual test outcomes, version/environment and CI receipts in the [technical matrix](evidence/member-c-acceptance-matrix-2026-11-30.md).
- [x] Extend the live browser journey through reschedule, assigned therapist delivery and reception privacy; add lookup policy/range gaps. All 16 checks passed in [PR #109](https://github.com/thimira20011/AyurFlow/pull/109).
- [x] Record a [Codex-assisted B-module source/test review](audits/member-c-clinical-review-2026-11-30.md), with concrete findings and owner follow-ups rather than an invented human sign-off.
- [x] Identify C's clearance-dependent Start error disclosure; author the assignment-before-clearance fix and six-state regression in [PR #110](https://github.com/thimira20011/AyurFlow/pull/110). Its final CI/review/merge receipt remains authoritative.
- [x] Prepare the [contribution inventory and module explanation](member-c-contributions.md), distinguishing assisted work from inherited team code.
- [ ] Record B/A/F responses, named-member guide rehearsal, original SRS/clinic decisions, handover acknowledgements and lecturer-required personal report details. Documented list/ID limits remain owner follow-ups. No external messages or acceptance outcomes were fabricated.

## Historical progress — 12 November 2026

- [x] Create the Member C execution checklist and record the confirmed member slot (SET-01 contribution only; full named team allocation remains open).
- [x] Inspect the existing scheduling implementation and historical evidence to identify the starting point. See [baseline record](evidence/member-c-baseline-2026-11-12.md).
- [ ] Complete Step 1 startup and baseline verification: toolchain/setup blockers remain; no AT06/07 pass is claimed.
- [x] Draft C's source-verified scheduling API/schema contract on `codex/member-c-scheduling-contract`; see [contract and review handoffs](api/member-c-contract.md). B/A/D/F review and the shared SET-06 acceptance remain open.
- [x] Implement independent room/therapist overlap, separate-resource and adjacent-boundary PostgreSQL cases on `codex/member-c-booking-race-tests`; [test setup and expected outcomes](evidence/member-c-booking-resources-2026-11-12.md). CI execution and B acceptance must be recorded before parent task closure.

## Progress — 23 November 2026

- [x] Implement controlled room/therapist availability-versus-booking cases in both lock orderings on `codex/member-c-availability-booking-races`; [setup and expected outcomes](evidence/member-c-availability-booking-2026-11-23.md). This checks off authored verification work only; CI results and B review are required before parent SCH-02/SCH-06 closure.

## Progress — 24 November 2026: session clearance

- [x] Author controlled start-versus-hold/cancel cases in both orderings, completion during hold and real-adapter cancellation audit rollback/retry on `codex/member-c-session-clearance-races`. See [setup and execution attachment](evidence/member-c-session-clearance-2026-11-24.md). B review and full AT04–07 acceptance remain open.
## Progress — 24 November 2026

- [x] Author atomic reschedule regression coverage on `codex/member-c-reschedule-integrity`: successful allocation changes, independent room/therapist conflicts, unavailable slots and controlled same-version concurrency. See [setup and results](evidence/member-c-reschedule-integrity-2026-11-24.md). CI execution and B review are recorded separately; SCH-03/SCH-06 and full AT06 remain open.

## Progress — 27 November 2026: scheduling recovery interface

- [x] Implement Figma-referenced loading/empty/error/retry states, stale-date protection, disabled mutation controls and preserved drafts on `codex/member-c-scheduling-recovery-ui` (SCH-05; contribution to UI-07).
- [x] Pass local lint, type/build, 23 unit tests and 53 browser tests, including seven new recovery cases and visual checks at both viewports. See [setup/results and CI attachment](evidence/member-c-scheduling-recovery-ui-2026-11-27.md). B/F review and full AT06/07/15 acceptance remain open.
## Progress — 27 November 2026

- [x] Author protected delivery API checks on `codex/member-c-delivery-api-verification`: therapist role/record access, active account and CSRF enforcement, invalid/repeated transitions, Unicode observations, read projections and audit privacy. See [setup and PR execution attachment](evidence/member-c-delivery-api-2026-11-27.md). B review and full AT07 acceptance remain open.

## Progress — 29 November 2026: booking patient selection

- [x] Replace new-booking patient UUID entry with protected name/code search and explicit selection on `codex/member-c-booking-selection`. Clear plan/stage references when the patient changes; retain selected drafts through schedule recovery.
- [x] Save four separate editable [Figma patient selector drafts](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=198-644) using the original booking card and shared controls. Original design-page root inventory remained unchanged.
- [x] Pass local lint, type/build, 23 unit tests and 63 browser tests; record setup, expected/actual results, screenshots and the corrected initial 401 test expectation in the [patient selector record](evidence/member-c-booking-patient-selection-2026-11-29.md).
- [ ] Obtain B/F review and attach repository CI outcomes in the associated PR. SCH-05 stays In progress; plan/current-stage/therapist lookup projections and full acceptance remain open.

## Progress — 30 November 2026: guide and demonstration preparation

- [x] Write the [scheduling staff guide](guides/member-c-scheduling.md), source-checking roles, availability, booking, reschedule/cancel, delivery, errors and known limits. Selector instructions explicitly require the version containing PR #107.
- [x] Prepare the [timed synthetic demo and rehearsal record](qa/member-c-scheduling-demo.md), including independent room/therapist conflicts, adjacency, retained reschedule state, delivery and a direct-API denial evidence step.
- [ ] Another named member rehearses the guide; B/F review it, record actual outcomes and defects, and acknowledge F's handover. These authored documents do not close OPS-03/OPS-06 or establish AT acceptance.
## Progress — 29 November 2026: booking stage and therapist lookups

- [x] Record the user's explicit synthetic-development authorization for minimal scheduling lookups; implement protected, paginated current-stage and therapist-label projections without exposing clinical notes or staff administration.
- [x] Replace raw new-booking plan/stage inputs with one linked choice; show therapist account labels, paginated options, recoverable lookup failures and stale-response guards. Preserve immutable reschedule references.
- [x] Save four separate editable [Figma lookup drafts](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=202-644); retain completed group designs. Pass local lint/type/build, 23 unit and 67 mocked browser checks.
- [x] Author real PostgreSQL protected lookup/projection/pagination tests and a browser → API → PostgreSQL selector booking journey. See [contract](api/member-c-booking-lookups.md) and [execution record](evidence/member-c-booking-lookups-2026-11-29.md).
- [ ] Attach CI execution outcomes and obtain independent A/B/F review; SCH-05 remains In progress until required acceptance is complete. PR #106 remains an unmerged dependency at authoring time.

## Read first and understand the starting point

Read [implementation plan](implementation-plan.md), [decisions](decisions.md), [team plan](team-plan.md), [task board](task-board.md), [testing](testing.md), [backend scheduling README](../backend/internal/scheduling/README.md) and [frontend scheduling README](../frontend/src/features/scheduling/README.md). Read the applicable nested AGENTS.md before implementation.

The baseline PDFs listed in [source documents](source-documents.md) are outside this checkout. The requirements below are derived from repository documentation; verify exact SRS wording against the supplied SRS before final acceptance.

Existing work to inspect and reuse:

| Area | Current repository evidence | Remaining check |
| --- | --- | --- |
| Schema | `backend/db/migrations/000015_scheduling.up.sql` | Review constraints, migration history and patient/plan/stage links |
| Business rules | `backend/internal/scheduling/service.go` | Verify access, availability, booking/rescheduling, lifecycle and clinical adapters |
| HTTP | `backend/internal/transport/http/scheduling.go`, conditional registration in `router.go` | Verify actual startup wiring, CSRF, roles, records and error responses |
| UI | `frontend/src/features/scheduling/`, `/scheduling` | New bookings use protected patient name/code search; plan/stage references and therapist labels remain follow-up work |
| Tests | Scheduling integration and QA04 tests; frontend scheduling/inventory browser test | Reproduce results; distinguish mocked browser checks from real full-stack evidence |
| Earlier checks | [9 November implementation record](evidence/scheduling-inventory-workflows-2026-11-09.md) | Historical results are not a new run or formal AT06–07 acceptance |

The central board still marks SCH-01–06 Pending while these implementations exist. Reconcile statuses with B after verification; do not rebuild the module solely because the board says Pending.

## Work order and provisional calendar

Dates are planning targets in Asia/Colombo, not promises of clinic approval. Fix integrity/access defects before UI polish. Keep failed tests and external decisions open at submission if unresolved.

| Order | Target | Tasks and requirements | Reviewer / dependencies | Deliverable |
| --- | --- | --- | --- | --- |
| 1 | 12–14 Nov | SET-01/05; scheduling baseline | B; A setup | Working local app, baseline results and gap list |
| 2 | 14–16 Nov | C contribution to SET-03/06, UI-03; SCH-01–06, CLN-01–06 | B; A contracts, F UI; DEC02/07/08 | Scheduling contract and wireframe review packet |
| 3 | 16–19 Nov | SCH-01/02; SCH-01–06, AT06 | B; A migration/auth | Verified schema and safe availability slice |
| 4 | 19–22 Nov | SCH-03; SCH-01–06, AT06 | B; current plan/stage links | Conflict-safe booking/rescheduling slice |
| 5 | 22–25 Nov | SCH-04; SCH-01–06, CLN-01–06, AT04–07 | B; D completion evidence, DEC02/08 | Assigned therapist delivery and clinical integration |
| 6 | 25–27 Nov | SCH-05, UI-03/07; AT06/07/15 | B; F UI, A permitted lookup APIs | Usable scheduling screens and real staff journey |
| 7 | 27–29 Nov | SCH-06, QA-01/03/04/06; AT06/07, contributions to AT04/05/13/15 | B; A/F integration | Reproducible acceptance records and defect fixes |
| 8 | 29–30 Nov | OPS-03/06; B peer reviews | B/F/A as applicable | Guide, personal contribution record and demonstration |

Task labels above use the team plan; confirm the exact per-feature SCH requirement mapping in the original SRS. C contributes to shared tasks without taking over their accountable owners.

## Step 1 — Start the application and establish a baseline

- [ ] Record current branch/commit and existing changes; preserve others' work. Use small task-focused branches under the repository's branch convention (default `codex/`).
- [ ] Follow root README toolchain/database instructions. Use synthetic data and explicitly configured authentication. Never commit local credentials.
- [ ] Start frontend, Go API and a disposable PostgreSQL database. Sign in as a synthetic receptionist, assigned therapist and clinician using the existing seed/setup process.
- [ ] Open `/scheduling`; trace one action from UI → API → service → database. Write a short explanation of rooms, availability, sessions, plan/stage links and session states.
- [ ] Run relevant baseline checks below. Record failures and unavailable prerequisites rather than claiming a pass.
- [x] Create a C gap list: implemented and verified, defective, missing, or blocked by a decision. Link findings to SCH task IDs. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.

Done when: you can start and explain the module, and B can reproduce the baseline. Startup alone does not pass AT06/07.

## Step 2 — Agree the scheduling contract and design

- [x] Draft `docs/api/member-c-contract.md` for C's SET-06 contribution: actual routes, request/response examples, bounded list behavior, validation/errors, role/record permissions, audit events and cross-module IDs. Source inspection complete; independent reviews remain pending in the contract.
- [x] For SET-03, supply synthetic availability/booking examples: adjacent slots, room overlap, therapist overlap, unavailable resource and failed reschedule. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] Review DEC02/08 with B: current-stage approval, hold/resume/cancel, future booking cancellation, completion of sessions already started during hold, and stage completion evidence. Keep undecided choices as gates.
- [ ] Review the existing empty-stage completion guard with B; the 9 November record describes a conservative guard, not clinic approval of a final completion policy. Coordinate D's preparation evidence requirements.
- [ ] Confirm shared lock order and transaction boundaries for start versus hold/cancel. A clinical decision and its session effects must commit or roll back together.
- [ ] Contribute UI-03 wireframes with F: availability, booking/reschedule, therapist list, delivery observations and error/empty states. Record review before calling design accepted.
- [ ] Ask A to review shared auth/errors and any new migration numbers. Do not edit applied migrations or B's clinical schema to bypass a handoff.

Done when: the technical contract has named reviews and unresolved external decisions are explicit. Preparing this packet can proceed while clinic decisions remain open.

## Step 3 — Verify schema and availability (SCH-01/02)

- [x] Inspect foreign keys and same-patient plan/stage consistency; room and therapist overlap constraints must work independently using `[start,end)` intervals. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] Verify valid active therapist/resource selection, valid time windows and UTC storage with Asia/Colombo display. Audit extra implementation restrictions against the SRS/decision register.
- [x] Verify authorized creation/change of availability and rejection of changes that invalidate existing bookings. Test the availability-change versus booking race with real PostgreSQL. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Check protected reads as well as writes, including observations hidden from reception and unrelated staff. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Force audit insertion failure and show that the availability/business change rolls back. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] Fix demonstrated gaps with new forward-only migrations only when needed, plus focused behavior tests and API documentation.

Done when: B reviews the slice and PostgreSQL evidence supports availability and schema integrity. Carry results into AT06.

## Step 4 — Verify booking and atomic rescheduling (SCH-03)

- [x] Book a valid synthetic patient/plan/stage with an available room and therapist; reject invalid or cross-patient links. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Prove adjacent slots succeed; separate simultaneous room-overlap and therapist-overlap requests each have one winner. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Reschedule successfully, then attempt a conflicting reschedule and prove the original committed booking survives unchanged. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Reject stale-version edits, forbidden direct requests and invalid availability. Check cancellation history and transaction audit behavior. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Record expected HTTP outcomes and safe UI messages; failures must leave prior state intact. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.

Done when: B reviews real PostgreSQL conflict/race/rollback results for AT06; no optimistic UI success conceals a backend failure.

## Step 5 — Verify therapist delivery and B integration (SCH-04)

- [ ] Only the assigned active therapist may start or record delivery. Deny other therapists, reception, and administrator-only users as required by record permissions.
- [x] Check latest plan/current-stage approval in the start transaction. Booking and invoice balance must never substitute for clinical clearance. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Test noncurrent, unapproved, held, cancelled and completed plan cases. Test concurrent start versus hold/cancel under the reviewed lock order. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Test session observations/completion, invalid/repeated transitions, history retention and failed-audit rollback. Keep observation bodies out of logs/audit metadata. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] With B, verify future unstarted session cancellation and retained delivered history. Verify advancement waits for required delivery/preparation evidence; coordinate D-owned logic rather than assuming session completion is sufficient.
- [x] Prove an already-started session can complete during hold under the documented rule. Keep undecided cancellation edge cases explicit. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.

Done when: B reviews the actual wired adapters and AT07 plus the C contribution to AT04/05 have recorded outcomes.

## Step 6 — Finish usable screens (SCH-05, UI-03/07)

- [ ] Walk through existing screens first. Prioritize defects that prevent a complete staff journey.
- [x] Replace raw-ID entry with usable patient/plan/current-stage/therapist selection where permitted APIs support it. Coordinate lookup projections with A/B; do not expose notes or broad staff data for convenience. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Show local dates/times, room/therapist availability, assigned sessions and appropriate state actions. Backend authorization remains authoritative. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [x] Handle loading, empty lists, validation, forbidden access, stale edits, conflicts and network failure with recoverable messages. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] Verify keyboard operation, labels, focus, Unicode observations and no unintended horizontal overflow at 1366×768 and 1024×768 with F.
- [x] Add a real full-stack scheduling journey using synthetic records and the actual Go/PostgreSQL services. Keep mocked UI checks separately labelled. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.

Done when: receptionist booking/rescheduling and assigned therapist start/delivery are usable through the integrated app and reviewed by B/F.

## Step 7 — Record acceptance and review B's work

- [ ] Execute AT06 and AT07 with setup, steps, expected/actual results, tester, date, commit, environment and evidence paths in `docs/evidence/`; link results from `docs/testing.md`.
- [ ] Include denied direct API access, room/therapist races, adjacent bookings, availability coverage, reschedule rollback, clinical clearance and audit rollback.
- [ ] Supply C's synthetic cases for QA-01, join F's patient-to-receipt walkthrough (QA-03), and join A/F's permission/audit sweep (QA-04). Fix C-owned defects from UAT (QA-06).
- [x] As B's reviewer, review PAT/CON/CLN evidence and the actual patient → consultation → plan → session join, including preserved signed history and AT04/05 concurrency. Record findings and review outcome; do not sign off from file presence or CI alone. See [30 November technical evidence/review scope](evidence/member-c-acceptance-matrix-2026-11-30.md); independent review remains open.
- [ ] Reconcile SCH-01–06 board status with B using evidence and review. Implementation awaiting review is not Done.

## Step 8 — Prepare submission and handover

- [x] Write `docs/guides/member-c-scheduling.md`: roles, availability, booking, reschedule/cancel, therapist delivery, common errors and limitations. See the guide and 30 November preparation record.
- [ ] Have another named member follow the guide with synthetic records; record actual steps, outcomes and review.
- [ ] Give F your OPS-03 guide contribution and OPS-06 demonstration segment; retain shared task ownership.
- [x] Prepare a repeatable demonstration script with authorized synthetic accounts, booking conflicts and a direct-API unauthorized-start evidence step. See `docs/qa/member-c-scheduling-demo.md`; fixture preparation and actual rehearsal remain pending.
- [x] Prepare the [contribution inventory](member-c-contributions.md) with assisted PRs, source review, fixes and actual execution links.
- [ ] Add personal details and confirm lecturer format/attribution requirements; do not invent hours or authorship.
- [ ] Record open decisions/defects and B/F review outcomes. No claim of clinic approval, real-data authorization or pilot readiness follows from the semester demonstration.

## Checks to use during implementation

From repository root, run `./scripts/check.ps1` for the shared checks. For focused backend verification, from `backend/`:

```powershell
go test ./...
# Set TEST_DATABASE_URL privately to an explicitly disposable PostgreSQL database first.
go test -tags=integration -count=1 ./internal/scheduling ./internal/clinical ./internal/transport/http
```

From `frontend/`, use `npm run test`, `npm run lint`, `npm run typecheck` and `npm run build`; run the relevant Playwright browser/full-stack cases for changed journeys using their documented setup. See [CI/test guide](ci-and-test-guide.md) and [full-stack setup](../frontend/tests/fullstack/README.md). A skipped database test is not integrity proof; a mocked browser test is not a full-stack pass.

**First implementation session:** complete Step 1, reproduce the current scheduling checks, and choose the first demonstrated gap with B. Do not start by rewriting the existing scheduling module.
