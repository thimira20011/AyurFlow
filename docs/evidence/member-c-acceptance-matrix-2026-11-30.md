# Member C automated verification and acceptance matrix

Prepared/tester: Codex automation for Member C, 30 November 2026, Asia/Colombo. Accountable owner C; independent B scheduling/clinical review and F UI/staff walkthrough remain pending. This records executed technical checks supporting AT06/07 and portions of AT04/05/13/15. It is not full AT sign-off, clinic approval or real-data authorization.

## Verified execution

Application/test head: `bcb40ca5beb7db3df69fd7aca0f050506a2c1838` in [PR #109](https://github.com/thimira20011/AyurFlow/pull/109), based on dev `674583358ce77c8f7a97157ce61001de5485fbe7`. All 16 push/PR check-runs completed successfully. Setup: GitHub-hosted Ubuntu, pinned Go 1.27.4 and Node 22.23.2/npm 10.9.8, isolated PostgreSQL 17.11 service with migrated per-test schemas, synthetic staff/records, Playwright's Chromium for browser cases. Tests run actual pgx/Gin transactions; full-stack harness uses HTTPS → built Next.js → Go → PostgreSQL without response interception.

Executed commands: `go test -race -tags=integration -shuffle=on -count=1 -timeout=5m -json ./...` plus the workflow's rejection of skipped tests; frontend lint/unit/typecheck/build, mocked browser suite and full-stack suite. Local lint/typecheck passed for the new TypeScript test. Local real Go/PostgreSQL runs remain unavailable (Go 1.26.2 installed, no Docker/psql/disposable database); CI results are not described as local runs.

Evidence: [integration log/artifact job](https://github.com/thimira20011/AyurFlow/actions/runs/46445879821/job/141943047020), [frontend job](https://github.com/thimira20011/AyurFlow/actions/runs/46445879821/job/141943047075), [full-stack browser job](https://github.com/thimira20011/AyurFlow/actions/runs/46445879821/job/141943046818). Inspected logs show 23 unit tests, 67 mocked browser cases and 26 full-stack cases passed; the extended scheduling booking/reschedule/delivery browser case passed in 1.7 seconds. Integration event inspection found no skipped cases. Use retained `postgres-integration-results` and redacted `auth-browser-results` workflow artifacts; mocked UI screenshots are local ignored output, not retained by the frontend CI job.

## Setup, steps and expected/actual outcomes

Each named test supplies its isolated synthetic fixture and assertions. The linked earlier evidence records give detailed interleavings and case setup. Actual outcomes below were checked against pass events in this execution's integration log, not inferred from test filenames.

| Task / acceptance contribution | Steps and expected outcome | Actual / evidence |
| --- | --- | --- |
| SCH-01, AT06 schema/link/resource integrity | Enforce same-patient plan/stage chain and independent room/therapist allocations; reject conflicting writes | Passed `TestBookingResourceConstraintsIntegration`; [detailed setup](member-c-booking-resources-2026-11-12.md). B schema review pending |
| SCH-02, AT06 availability | Gate availability edits versus booking in both orderings; retain valid coverage and audit consistency | Passed `TestAvailabilityBookingInterleavingsIntegration`; [setup](member-c-availability-booking-2026-11-23.md) |
| SCH-03, AT06 reschedule | Move successfully; reject independent resource conflicts/unavailable slots; compare original full row; race same-version moves | Passed `TestRescheduleConflictIntegrityIntegration` and `TestConcurrentRescheduleVersionIntegration`; [setup](member-c-reschedule-integrity-2026-11-24.md) |
| SCH-04, AT04/05/07 join | Run real start versus hold/cancel in both lock orderings; complete started delivery during hold; retain history | Passed `TestSessionStartPlanDecisionInterleavingsIntegration`, `TestBookingClearanceAndCancellation`; [setup](member-c-session-clearance-2026-11-24.md) |
| SCH-04/06, AT07/13 access/lifecycle | Anonymous/CSRF/role/assignment denial, inactive accounts, invalid/repeated transitions, Unicode and safe role projections | Passed `TestSchedulingDeliveryHTTPPermissionsIntegration` and `TestSchedulingDeliveryHTTPLifecycleIntegration`; [setup](member-c-delivery-api-2026-11-27.md) |
| AT13 transaction audit/privacy | Force audit write failure; compare unchanged business state; hide observations from reception and audit metadata | Passed `TestQA04SchedulingAuditFailureRollsBack`, `TestPlanCancellationSessionAuditRollbackIntegration`, `TestQA04SessionObservationAccess` |
| SCH-05, AT06/13 lookup | Patient/current/approved stage projection, pagination over 28 records, active therapist account/window predicates, stale clearance rejection | Passed `TestSchedulingBookingLookupsIntegration`; [setup](member-c-booking-lookups-2026-11-29.md) |
| SCH-05, AT13 lookup policy extension | Billing/dispensary/report-reader denial, explicit mixed role then revocation, disabled actor, half-open boundaries and nil cursors, duplicate windows | Passed `TestSchedulingLookupPolicyBoundariesIntegration` in PR #109 |
| SCH-05, AT06/07 real screens | Create authorized clinical prerequisites, book by selectors, reschedule via UI, compare identity/version/time; start/complete in assigned therapist browser; verify saved Unicode and reception privacy | Passed real `scheduling-lookups.spec.ts` journey (1.7s), within 26/26 full-stack suite |
| SCH-05/UI-07, AT15 interface support | Keyboard, Unicode, visible validation/focus, both target viewports, failed/stale reads and no duplicate write retry | 67/67 mocked browser tests passed; these are separate from real full-stack evidence and named staff usability acceptance |

## Open acceptance and defects

- Start record-scope ordering finding: source could return clearance-dependent errors to an unrelated therapist. [PR #110](https://github.com/thimira20011/AyurFlow/pull/110) filters assignment before clearance and adds six-state regressions. Its execution/merge/review are recorded in that PR; do not infer the fix exists in the PR #109 head above.
- B must review schema, races, cancellation history, empty-stage completion and the D preparation-evidence requirement. D/B/clinic agreement remains a gate, not an invented completion rule.
- A/B/F must review the new minimal lookup projections and interface contracts; synthetic-development authorization is recorded, clinic/real-data authorization is not.
- Daily session/availability lists cap at 200 and rooms at 100 without continuation; availability management still needs a staff ID and some cards show UUIDs. These known limits remain in the user guide; no complete-register or final-usability claim follows.
- C's [B-module source review](../audits/member-c-clinical-review-2026-11-30.md), F's named staff walkthrough, clinic UAT, original SRS mapping, and complete AT06/07/13/15 sign-off remain open in their respective scope.

For independent execution, follow [CI setup](../ci-and-test-guide.md), the [full-stack README](../../frontend/tests/fullstack/README.md), the [synthetic examples](../qa/member-c-examples.md) and [staff rehearsal script](../qa/member-c-scheduling-demo.md). Record reviewer/tester/date, exact version/environment, deviations, defects and actual results. Do not replace this execution's version when a later PR passes; append a new receipt.
