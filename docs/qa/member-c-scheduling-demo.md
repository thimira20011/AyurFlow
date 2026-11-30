# Member C scheduling demonstration and rehearsal

Prepared 30 November 2026. C owns this OPS-03/OPS-06 contribution; B reviews scheduling/clinical content and F coordinates the group's demonstration. Related SCH-01–06; supports AT06/07/15 rehearsal without replacing acceptance evidence. Use the [staff guide](../guides/member-c-scheduling.md).

Status: script prepared and source-checked; **manual rehearsal not executed**. Automated evidence remains in the existing [lookup record](../evidence/member-c-booking-lookups-2026-11-29.md); it is not evidence that another member followed this script.

## Prepare before presenting

- [ ] Record the application commit and verify it includes PR #106/#107 selector functionality. Check required CI and review/merge status separately.
- [ ] Use a disposable synthetic environment with configured HTTPS/auth. Follow [setup](../../frontend/tests/fullstack/README.md) or the authorized [operator procedure](../operations.md). Keep credentials outside the script and repository.
- [ ] Use separate browser profiles for reception, assigned clinician, therapist A and unrelated therapist B. Ask the administrator/operator to provision accounts privately; no shared passwords or added bypass roles.
- [ ] With B, create two distinguishable synthetic patients, each with its own assigned clinician and an approved current stage on an active plan. Keep patient codes and internal references in a private synthetic rehearsal sheet. This guide does not approve a real treatment plan.
- [ ] Select a future clinic date at rehearsal time, preferably at least three days ahead. Display Asia/Colombo throughout. Use unique room codes for each run.
- [ ] Arrange room R1 and therapist A availability 09:00–13:00. Arrange room R2 and therapist B for the same range. Initial therapist availability entry still requires exact staff IDs from the authorized setup.
- [ ] Begin with no other allocations for these resources/times; check existing bookings rather than deleting history to make the example fit.

## Suggested seven-minute segment

| Time | Presenter action | Expected observable result |
| --- | --- | --- |
| 0:00–0:45 | Reception opens Schedule, selects the clinic date and explains rooms, therapist windows and Asia/Colombo | Saved availability visible; empty schedule is not described as universal availability |
| 0:45–1:45 | Search patient P1 by code, explicitly select it, choose its eligible plan/current stage, room R1 and therapist A; book 10:00–10:30 | One confirmed Booked session; saved identity and allocation match selections |
| 1:45–2:30 | For P2, try 10:15–10:45 in R1 with therapist B | Room conflict rejected; P1's saved booking remains intact; no second booking created |
| 2:30–3:00 | Refresh/reselect, then try P2 at 10:15–10:45 in R2 with therapist A | Therapist conflict independently rejected; earlier saved state retained |
| 3:00–3:45 | Refresh/reselect and book P2 in R1 with therapist A at 10:30–11:00 | Adjacent boundary accepted; two distinct saved sessions |
| 3:45–4:30 | Move P2 to 11:00–11:30; then try moving it into P1's 10:00–10:30 slot | First move confirmed; conflicting move rejected and P2 remains at 11:00–11:30 |
| 4:30–5:15 | Open therapist B's assigned-session view; compare it with therapist A's view | B does not see A's session or get its Start control; A sees the assigned session |
| 5:15–6:15 | Therapist A starts P1, records a short synthetic Unicode observation, then completes | Booked → In progress → Completed; saved delivery retained |
| 6:15–7:00 | Reception refreshes, shows completed status without observation body, and cancels P2 with a synthetic operational reason | Clinical observations hidden from reception; P2 marked Cancelled, history retained |

Source behaviour currently does not enforce scheduled-time proximity on Start; this future-date synthetic rehearsal demonstrates permissions/state transitions, not permission to deliver treatment early in real use. If the implementation changes, revise the fixture and record the difference before presenting.

A hidden Start control is a UI access check, not a direct-API denial proof. To demonstrate an **unauthorized start rejection**, use the real authenticated HTTP fixture `TestSchedulingDeliveryHTTPPermissionsIntegration` and its unrelated-therapist start case, with its actual CI log/version. The fixture requests the forbidden action against another therapist's session and expects generic 404 with unchanged session/audit state. Do not paste cookies or tokens into a terminal or weaken roles to stage the example. If that evidence cannot be shown, mark the direct-API portion pending rather than calling the hidden button sufficient.

## Optional clinical and recovery extensions

- With B, hold a plan before Start: a new start must fail. With a separate already-started fixture, hold then complete: completion during hold remains allowed. Restore/retain state only through supported clinical actions; do not present an undecided cancellation-completion edge as approved.
- In an isolated environment, rehearse a failed read or lost connection with F/A. Keep drafts, refresh and inspect committed state before retrying a write. Do not disconnect a shared deployment to manufacture an outage.
- Try keyboard-only navigation, Sinhala/Tamil observations and widths 1366×768 and 1024×768. Record focus, wrapping and overflow findings; historical browser passes do not replace a named-member walkthrough.

## Rehearsal record

Copy this table into a dated execution record under docs/evidence when a teammate actually rehearses. Do not prefill success or invent a tester.

| Field | Result |
| --- | --- |
| Task / scope | OPS-03/OPS-06 C contribution; exact AT steps exercised |
| Date / timezone | Pending; Asia/Colombo |
| Tester / presenter / reviewer | Pending named members |
| Version / environment | Pending commit, browser/OS, PostgreSQL, configured HTTPS origin; no secrets |
| Setup | Synthetic patient codes/resources and role profiles; do not include credentials |
| Steps | Actual sequence, including differences from this script |
| Expected / actual | Per-step outcome; mark skipped/failed steps explicitly |
| Evidence | Redacted screenshots/log references and direct API denial case/version |
| Defects / retest | Issue references, responsible owner, fix version and actual retest |
| Guide usability | Could another member follow it unaided? Record confusing labels/steps |
| Handover | F recipient/date and remaining decisions/review actions |

The personal contribution report should link authored PRs/commits, actual tests, reviews and fixes separately from existing team code. Lecturer requirements and the exact submission format still need confirmation. Do not include real patient data, credentials or claims of clinic approval.
