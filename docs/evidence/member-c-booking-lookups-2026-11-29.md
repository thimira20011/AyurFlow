# Booking stage and therapist selectors — 29 November 2026

TASK-SCH-05; C owner, B reviewer with A API/access and F UI review pending. Supports SCH-01–06 and partial AT06/13/15 evidence. User explicitly allowed minimal synthetic scheduling lookups; see [decision](../decisions.md) and [implemented contract](../api/member-c-booking-lookups.md). Branch `codex/member-c-booking-lookup-contract` builds on unmerged PR #106. The associated PR execution section records the final SHA and repository CI results; no parent task or clinic acceptance is claimed.

## Changed behaviour

Reception selects one eligible plan/current-stage pair instead of entering two UUIDs. Only active plans with an approved current stage belonging to the selected patient appear. Therapist choices show existing login labels for active therapist accounts with recorded availability overlapping the date. A lookup is not a reservation, conflict-free promise or clinical clearance; existing booking/start transaction checks remain authoritative.

Both read endpoints enforce active receptionist access in a PostgreSQL transaction and return only their reviewed-for-development DTO fields. The stage query repeats patient/current/approval predicates on every page. The therapist query repeats active role and half-open availability predicates, using EXISTS to avoid duplicates. Lists are bounded to 25 with explicit continuation. Reads write no business audit; mutations retain their existing CSRF, audit and rollback behaviour.

The UI supports Load more, distinct loading/empty/failure states and read-only retry. Abort/generation and render-key guards hide stale options immediately on patient/date changes. A date change clears the selected therapist. A booking conflict clears stage/therapist choices for reselection. Rescheduling keeps original patient/plan/stage references, including a fallback for an existing therapist absent from the currently loaded lookup page.

## Design

[Separate editable Figma page](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=202-644): ready, loading, no eligible stage and lookup failure/retry. Created with the Figma plugin using figma-use/figma-generate-design; implementation uses figma-design-to-code context. Existing booking card, Field/Button instances, variables, fonts and paper asset were reused. Ready/failure Figma screenshots and the rendered 1366-width selector screenshot were visually inspected. The original page's 49 top-level IDs/names/positions/dimensions were unchanged. Independent design review remains open.

## Setup and expected/actual local results

Tester: Codex for Member C; 29 November 2026, Asia/Colombo. Windows; Node 22.23.2, npm 10.9.8, Next 16.3.8 and Chrome 158.0.8127.37. Synthetic data only. From frontend, run lint, test, typecheck, build and test:browser with the pinned toolchain. This workspace used cached packages through `npm exec --offline --package=node@22.23.2 --package=npm@10.9.8 -- ...`; browser channel override was chrome.

| Steps | Expected | Actual local result |
| --- | --- | --- |
| Search/select patient, choose linked stage and labelled therapist, book at both target viewports | Correct linked IDs and UTC instants, one write; no overflow; selection reset after confirmed success | Passed; existing selector tests updated to real UI choices |
| Follow stage and therapist continuation, including duplicate therapist in mocked later response | Later options selectable, duplicate removed, POST uses chosen linked IDs | Passed |
| Return lookup 503, retry into no eligible stage | Error then generic clinician-review guidance; booking disabled; retry sends no mutation | Passed |
| Delay an old patient's stage response, select another patient and release old response | Latest stage remains selected; old plan option never appears | Passed |
| Change date with therapist selected | Previous therapist selection cleared | Passed |
| Existing recovery, keyboard, Unicode, time validation, session expiry and reschedule cases | Preserved behaviour and immutable clinical references during reschedule | All 63 prior browser cases passed after fixture adaptation |

Final local results: 23/23 unit tests and 67/67 mocked browser tests passed. Lint, TypeScript/type generation and production build passed. Browser suite took 37.5 seconds. Tests retain the existing two-viewport screenshots in ignored Playwright output; CI does not archive mocked selector screenshots. These checks do not prove live API/database behaviour.

## Authored PostgreSQL and full-stack cases

`backend/internal/transport/http/scheduling_lookups_integration_test.go` uses real authenticated Gin/pgx fixtures. It checks anonymous and forbidden actors, exact minimal projections, UUID/window validation, cross-patient cursor isolation, current/approved/active eligibility, held and terminal plans, inactive/revoked therapist roles, no read mutation, traversal of 28 stage and therapist options, and booking rejection after a lookup becomes obsolete through hold.

`frontend/tests/fullstack/scheduling-lookups.spec.ts` creates a synthetic patient, clinician assignment, signed consultation and approved current stage through real APIs; adds resource windows; then books through the rendered patient/stage/therapist selectors over HTTPS. It verifies the committed booking through the protected API, reception's denied full-plan read and administrator-only denied lookup. No browser API mocking is used in that case.

Local Go/PostgreSQL/full-stack execution was unavailable: installed Go 1.26.2 differs from required 1.27.4, and no disposable database is configured. These cases require successful repository CI evidence in the associated PR before merge. A/B/F review, additional policy edge review and complete AT06/07/13/15 acceptance remain open; authored tests alone are not a pass.
