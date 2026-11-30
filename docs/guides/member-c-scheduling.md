# Scheduling and therapist delivery — staff guide

Owner: Member C. Reviewer: Member B; F supports the staff walkthrough. TASK-OPS-03 (C contribution), preparing TASK-OPS-06; supports SCH-01–06 and AT06/07/15 documentation. Prepared 30 November 2026.

This guide describes the synthetic-development scheduling workflow. The patient selector requires PR #106; the linked stage and labelled therapist selectors require [PR #107](https://github.com/thimira20011/AyurFlow/pull/107), or a version containing those changes. Record the demonstrated commit before rehearsal. If those selectors are absent, use the matching version before following the booking steps; their absence is not permission to bypass clinical checks. Merge/review status must be checked separately.

The guide has been checked against source; another member's execution and review remain pending. It does not establish clinic approval, real-data authorization or acceptance. Use [operations](../operations.md), [staff access](member-a-administration.md) and [the full-stack fixture instructions](../../frontend/tests/fullstack/README.md) for setup. An operator supplies the configured HTTPS address and synthetic accounts privately. There are no credentials in this guide.

## Roles and preparation

| Role | Scheduling work |
| --- | --- |
| Receptionist | Manage rooms/availability, search patients, choose eligible stage and therapist, book/reschedule/cancel |
| Assigned therapist | View assigned sessions, start a booked session after clearance, record completion |
| Clinician assigned to the patient | Own clinical approval and plan decisions; inspect sessions within permitted patient scope |
| Administrator only | Manage authorized staff access; no scheduling or clinical permission merely from being administrator |

For a rehearsal, arrange one receptionist, one assigned clinician, therapist A and unrelated therapist B, plus an administrator if account setup is needed. Use separate browser profiles for different people; ordinary tabs share sign-in cookies. Do not add extra roles to make a denial test succeed.

Ask B to prepare a synthetic registered patient, clinician assignment, signed consultation and an active care plan with an approved current stage. Patient creation alone does not make a stage bookable. Ask the authorized operator for therapist A's staff ID for initial availability entry; the current management form still requires that ID. Login labels in the booking selector are account identifiers, not personal names.

The [demo checklist](../qa/member-c-scheduling-demo.md) gives a concrete synthetic schedule and rehearsal record.

## Open and read the schedule

1. Sign in with your own synthetic staff account and open **Schedule** (`/scheduling`). Reception sees **A considered schedule.**; therapists see **Your assigned sessions.**
2. Set **Clinic date**. Times shown and entered use **Asia/Colombo**. The backend stores UTC; enter local wall-clock times in the labelled fields rather than manually converting them.
3. Wait for the date to load. **No sessions yet** means no returned bookings, not that every room or therapist is free. Check **Availability** separately.
4. Use **Refresh schedule** after another staff member changes a record. Previous lists are hidden during a failed or unfinished date refresh; changing records is blocked until the date loads successfully.

Session states are **Booked**, **In progress**, **Completed** and **Cancelled**. A booking is an allocation; it is not approval to begin treatment.

## Create rooms and record availability

Receptionist only:

1. Expand **Manage rooms and availability**.
2. Enter **Room code** and **Room name**, then select **Add room**. Use distinct synthetic codes so repeated rehearsals do not collide with existing rooms.
3. In **Resource type**, choose **Room** and select the room. Enter **Available from · Asia/Colombo** and **Available until · Asia/Colombo**, then select **Record availability**.
4. Repeat for **Therapist**, using the active therapist's exact **Therapist staff ID** supplied through the authorized setup process.
5. Check both saved windows in **Availability**. Each booking needs one room window and one therapist window covering its entire duration. Two adjacent shorter windows do not automatically form one covering window.
6. To edit a saved window, select its **Change window** button, adjust the dates/times and select **Save availability change**. **Discard change** leaves the saved window untouched.

Availability cannot be changed in a way that leaves an existing booking without required coverage. A rejection means review the affected bookings and coordinate a valid change; do not remove database rows or alter history to force it through.

## Book a session

Receptionist only, on a version containing the selector changes:

1. Choose the clinic date and wait for availability and therapist accounts to load.
2. Under **Book a session**, enter **Patient name or code**, then select **Search patients**. Search alone does not select a patient. Choose the correct name and patient code from the results and check **Selected patient**.
3. Choose **Eligible plan / current stage**. Each option keeps the plan and stage linked. Only approved current stages on active plans for the selected patient appear. Full plan references distinguish multiple options.
4. If the list has further pages, use **Load more stages** or **Load more therapist accounts**. Patient search returns up to 25 matches; refine the name or use the patient code if the patient is missing.
5. Choose **Room** and **Therapist**. Therapist labels identify active accounts with a recorded window overlapping the selected date; they do not guarantee that the precise slot is covered or conflict-free.
6. Enter **Start · Asia/Colombo** and **End · Asia/Colombo** within both recorded windows. End must follow start. New bookings require a future start and a duration of at most 24 hours.
7. Select **Book session** once. Wait for **Session booked.** and verify the saved session in the schedule. The form clears only after confirmation and successful refresh.

Changing the patient clears plan/stage references. Changing the clinic date clears the therapist choice. No eligible stage means ask the assigned clinician to review the plan; reception cannot approve stages through booking. Invoice balance does not provide clearance.

Room and therapist overlaps are checked independently. Adjacent sessions may meet at an endpoint: 10:00–10:30 and 10:30–11:00 do not overlap. Another user can change eligibility or take a slot after a lookup; the save transaction decides whether the booking succeeds.

## Reschedule or cancel

1. Find the correct **Booked** session by patient reference, room and time. Session cards may still show patient UUIDs; confirm the reference against the synthetic setup record rather than guessing.
2. Select **Reschedule**. The form becomes **Reschedule session**. Patient, plan and stage references are fixed; this action changes allocation/time, not the clinical chain.
3. Select a room/therapist and enter the new time, then select **Save new slot**. An existing therapist may appear as an ID fallback if absent from the loaded lookup page; the backend still validates it.
4. Confirm **Booking moved.** and the new saved slot. On a conflict, the previously committed booking remains. Refresh and inspect the original slot before trying a different allocation. Stale edits also require a reload.
5. **Discard changes** abandons the draft and returns to a new booking with no patient selected.
6. To cancel a booked session, enter its **Cancellation reason**, select **Cancel booking** and verify **Booking cancelled.** and **Cancelled** status. Use a short synthetic operational reason, not clinical note text.

Rescheduling is restricted to future booked sessions. Cancellation does not delete history. There is no undo/reopen control for a cancelled session; use the authorized workflow for any new booking.

## Start and complete delivery

Assigned therapist only:

1. Sign in as the therapist assigned to the session, open **Schedule**, select its clinic date and locate the session under **My sessions**.
2. Select **Start session**. The service rechecks assignment, account/role, active plan and current-stage approval in the transaction. Confirm **Session started.** and **In progress** before recording delivery.
3. Select **Record completion**, enter **Delivery observations**, then select **Complete session**. Confirm **Delivery recorded.** and **Completed** status. Unicode observations are supported; the backend limit is 8000 UTF-8 bytes, so a long Unicode entry can reach the limit before the browser's character counter.
4. Completed delivery history has no edit/reopen action in this screen. Report a correction need through the agreed workflow rather than changing saved rows.

Holding a plan blocks new starts. An already-started session may complete during hold under the documented rule. Plan cancellation retains history and cancels future unstarted bookings through the clinical workflow. Do not use this guide to infer an approved completion-after-cancellation policy or permission to advance a stage; B owns clinical decisions and D owns preparation evidence.

## Errors, recovery and support

| What you see | What to do |
| --- | --- |
| Date failed to load | Use **Retry loading schedule**. Draft selections are retained; retry performs reads only. |
| Stage/therapist lookup failed | Use **Retry booking stages** / **Retry therapist accounts**. Do not substitute IDs from another patient's plan. |
| No eligible current stage | Ask the assigned clinician to review the patient's plan. Reception cannot override eligibility. |
| No therapist accounts have recorded availability | Check date and saved therapist windows with reception; use later pages where offered. |
| End-time validation | Correct the focused end field to follow start; then review coverage. |
| Slot or clinical clearance changed | Reload, reselect eligible options and choose a valid slot. Do not repeatedly send the same booking. |
| Record unavailable to your account | Confirm your account, role and assignment with the responsible owner. Absence of a control is not permission to call its API. |
| Session ended | Sign in again and inspect the saved schedule before repeating an earlier action. |
| Action may have completed / connection lost after saving | Refresh and compare saved patient, time, room, therapist and status. A failed response does not prove the write rolled back. Do not rebook blindly; ask C/operator to resolve an ambiguous result. |

If access or connectivity fails, follow the shared [outage and controlled re-entry procedure](../operations.md#outage-and-controlled-re-entry). The application has no offline sync. Do not improvise a paper process, reset the database or recreate records without the agreed reconciliation procedure.

For support, record the application commit/version, clinic date/timezone, role, action, expected/actual outcome and redacted error. Give C scheduling defects, B clinical eligibility questions, A account/service-access problems and F shared interface issues. Use approved private channels; never include passwords, session cookies, CSRF tokens or real patient/observation text in screenshots or tickets.

## Limits and handover review

The day session/availability reads are currently capped at 200 and rooms at 100 without continuation; a displayed count is not a complete register for a busy range. Stage/therapist lookups have explicit pagination, but resources absent from the first page can still appear by ID in other lists. Confirm records through an authorized owner if a list is incomplete. No automatic scheduling optimization, clinical approval, billing clearance or historical correction workflow is provided here.

- [x] Source-check labels, roles, rules and recovery instructions against scheduling services/workspace and test fixtures on 30 November 2026.
- [ ] B reviews scheduling/clinical statements; F reviews usability and handover fit.
- [ ] A different named member follows the guide with synthetic records and records actual results using the [demo/rehearsal record](../qa/member-c-scheduling-demo.md#rehearsal-record).
- [ ] Resolve recorded defects, supply the guide/demo contribution to F and record handover recipient/date.

Authored documentation is not a completed rehearsal, AT acceptance or pilot approval.
