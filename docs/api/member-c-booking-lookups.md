# Booking lookup contract — Member C

Status: **implemented for explicitly authorized synthetic development; independent review pending**, 29 November 2026. TASK-SCH-05 implementation with TASK-SET-06 and TASK-UI-03 contributions; requirement scope SCH-01–06, partial AT06/AT13/AT15 support. Accountable owner C; reviewer B, with A reviewing access/API and F reviewing interface integration. Original SRS mapping still requires the source PDFs listed in [source documents](../source-documents.md).

Source baseline: dev `311ef22795d75e7d4dfc83bcc27a04e2eac4cc61`. [PR #106](https://github.com/thimira20011/AyurFlow/pull/106) supplies patient selection but was still open when this packet was prepared. This implementation builds on #106 and must follow that dependency when merging. It adds two protected read endpoints without schema changes. Published OpenAPI remains unchanged pending independent permission review; this contract documents the implemented routes.

## Explicit synthetic-development access decision

The existing patient endpoint permits receptionist demographic search/read with per-record checks. Full care-plan reads require an assigned clinician. Staff listing is an administrator operation. Neither permission can be borrowed to make booking selectors work.

[AGENTS.md](../../AGENTS.md) says: "Treat undecided items as gates, not approved defaults." The [clinic review record](../clinic-rules-review.md) still asks what minimum patient and booking details receptionists may see. The [authorization instructions](../../backend/internal/authorization/README.md) require checking the permitted projection and prohibit reusing demographic permission for notes/reports/exports.

On 29 November 2026, the user explicitly answered "Allow these minimal scheduling lookups" to the stated reception-only plan/stage identifiers and labels plus active therapist login labels, with clinical text/checklists and account-management details excluded. The implemented scope is synthetic development only; independent A/B/F review, clinic policy and real-data gates remain open. See docs/decisions.md.

| Projection | Returned fields | Always excluded |
| --- | --- | --- |
| Eligible current stage for a selected patient | `planId`, `stageId`, `stageLabel` | Consultation/source text, notes, reasons, checklists, approval actor/time, decisions and noneligible plan history |
| Therapist account with a recorded window in the requested range | `id`, `label` (existing `login_identifier`) | Password hash, sessions, role lists, administration controls, recovery data and other staff account fields |

`stageLabel` is a clinical pathway label and `label` is a login identifier; both are within the user-authorized projection; independent review remains open. Staff accounts currently have no display-name field. Calling the login label a person's name would be misleading. A later human-readable display-name feature belongs to A and would require its own approved schema change.

## Implemented read contracts

The production scheduling service registers the routes below when authenticated scheduling is enabled. Both use the existing authenticated `/api/v1` group, validated middleware actor, same-origin protections and `Cache-Control: no-store`. GETs do not mutate records or rotate booking state. Existing mutation CSRF and audit requirements remain unchanged.

### Eligible plan/current-stage options

`GET /api/v1/scheduling/booking-stages?patientId=<UUID>&afterPlanId=<UUID>`

`patientId` is mandatory; `afterPlanId` is optional. Use a fixed page size of 25 and fetch 26 rows to determine continuation. Sort by plan UUID ascending, with `plan_id > afterPlanId`; at most one current stage is returned per plan. Missing/malformed/nil UUIDs are rejected. An empty result returns `items: []`, never null. `nextAfterPlanId` is null on the last page.

Synthetic example:

```json
{
  "items": [{
    "planId": "8a274f30-1111-4111-8111-111111111111",
    "stageId": "9b385041-2222-4222-8222-222222222222",
    "stageLabel": "Preparatory"
  }],
  "nextAfterPlanId": null
}
```

In one backend transaction: recheck the active actor and receptionist role; apply the approved booking-patient record policy; verify the patient exists; then select only plans belonging to that patient whose status is active and whose current stage is approved. Match both the plan link and `stage.ordinal = plan.current_stage_ordinal`. Do not return future, unapproved, held, cancelled, completed or other-patient stages. The cursor never replaces patient/eligibility predicates. Multiple eligible plans must remain selectable; the current schema does not establish one active plan per patient.

The explicitly authorized synthetic receptionist record scope covers existing patients for this minimal booking projection, matching the existing booking role scope. The scheduling service enforces its own active role and patient existence/link predicates; demographic access alone does not grant broader clinical access.

### Therapist account labels

`GET /api/v1/scheduling/therapists?start=<RFC3339>&end=<RFC3339>&afterId=<UUID>`

Require `end > start`, with at most 31 days, consistent with existing scheduling range reads. Convert instants to UTC. `afterId` is optional, with the same non-nil UUID validation and page-size/continuation rules. Return distinct active staff accounts with the current therapist role and at least one therapist availability window overlapping `[start,end)`. Sort by staff UUID ascending, independently of mutable login labels. Use an `EXISTS` predicate so multiple windows cannot duplicate an account. An empty result is `items: []`; `nextAfterId` is null on the last page.

```json
{
  "items": [{
    "id": "ac496152-3333-4333-8333-333333333333",
    "label": "therapist.demo"
  }],
  "nextAfterId": null
}
```

Only the active receptionist role may request this projection. This is a shared scheduling-resource scope over the requested window, not permission to read staff administration or therapist session records. Check the actor's account/role inside the read transaction and filter current target account/role state in the SQL. Do not query an administrator-only endpoint from reception.

An account having a window overlapping the requested date does **not** guarantee it can take the proposed slot. Do not label results as conflict-free therapists. Existing booking checks still require one window covering the entire session, an active therapist, an active room and separate database overlap constraints. Lookup responses reserve nothing.

### Errors and logging

| Condition | HTTP result |
| --- | --- |
| Missing/expired/disabled session | 401 from existing middleware; remove protected UI |
| Active actor lacks receptionist role or requested patient is unavailable under approved policy | Generic 404 without record labels/identifiers |
| Missing or malformed RFC3339 values | 400 safe validation envelope |
| Invalid/nil patient or cursor UUID, reversed/oversized window | 422 safe validation envelope |
| Authorized patient has no eligible stage / range has no therapist window | 200 with empty items and null continuation |
| Database failure | 503 safe envelope; no SQL or clinical text |

Check the service role before record-dependent reads. Follow the existing scheduling error envelope. Parameterize all query values, including cursors. Do not log response labels, patient search terms, clinical text, session cookies or credentials. These pure reads add no business mutation audit event; audit/telemetry policy changes need A review.

## Interface behaviour

The [separate Figma review draft](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=202-644) reuses the original booking panel, local Field/Button instances, variables and paper treatment. Frames: ready `202:645`, loading `202:669`, no eligible stage `202:694`, failed lookup/retry `202:719`. These are editable reference designs for the wired selectors; they do not establish acceptance. No completed group design was edited.

1. Select a patient using #106. Load the eligible current-stage options only for that patient. No automatic first-option selection.
2. Present a combined plan/current-stage choice so users cannot accidentally mix IDs. Show the stage label and a plan reference; keep the full UUID accessible for disambiguation, and show full references if shortened references collide. Submit the linked IDs from the chosen option.
3. Load therapist labels for the selected clinic-date range; associate IDs with the existing availability list. Show the label as a therapist account, not an invented personal name.
4. Provide explicit Load more controls while a continuation exists. Append without duplicates. Never silently treat a partial first page as a complete list. Later pages are live reads, not an eligibility snapshot.
5. On patient changes, clear the combined plan/stage and abort/ignore obsolete patient lookups. On date changes, invalidate therapist choices/results before enabling booking. Preserve room/time drafts for correction.
6. Loading, no eligible stage, no therapist window and failed lookup are distinct states. Disable new booking until both required choices are available and selected. Retry performs reads only. Use generic clinician-review guidance, without disclosing why a plan is noneligible.
7. On 401, use the shared sign-in guard. Other failures give accessible, recoverable messages. Keep labels, visible keyboard focus, Unicode support and both 1366×768 / 1024×768 layouts.
8. On 409, require fresh schedule and lookup reads, then explicit revalidation/reselection. Never automatically repeat a booking. Reschedule must preserve its patient/plan/stage; do not drop an existing resource simply because it is absent from the first lookup page.

The booking transaction and session-start clearance remain authoritative even after a successful lookup. No optimistic UI state may claim a booking succeeded before its existing API confirms it.

## Implementation and verification checklist

These are the broader review/acceptance checklist. Authored tests and actual local/CI results are recorded separately in docs/evidence/member-c-booking-lookups-2026-11-29.md; unchecked cases must not be inferred from source inspection. Use synthetic fixtures and real PostgreSQL for service/HTTP permission and integrity cases. Browser mocks are separate interface evidence.

- [ ] Record the synthetic-development access decision and A/B review outcome, including exact fields and record scope. Keep clinic/real-data gates open.
- [ ] Implement C-owned read DTOs/queries and transport handlers with service-side role/record checks. Add no migration or B/A schema edits for this slice. Publish OpenAPI only after implementation and permission review.
- [ ] Prove anonymous/expired/disabled sessions are denied, and administrator-only, clinician-only, therapist-only, billing and dispensary actors cannot read these new projections. Test current DB roles after revocation and explicit multi-role behavior.
- [ ] Prove another patient's stages never appear, including cursor reuse. Check missing patient, UUID validation and permitted patient's empty result.
- [ ] Prove only active/current/approved plan stages appear; test held/cancelled/completed plans, future stages and multiple eligible plans.
- [ ] Prove inactive accounts, revoked therapist roles and accounts without overlapping availability are omitted. Test half-open overlap boundaries and multiple windows without duplicate staff.
- [ ] Create more than 25 plans/therapists and traverse every page without omission/duplication; validate malformed cursors and repeated predicates on all pages.
- [ ] Assert response keys exactly match the reviewed projection and private consultation/checklist/account fields are absent. Failed reads must not change business or audit rows.
- [ ] Race or sequence lookup then hold/revoke/change availability; the existing booking transaction must reject obsolete choices and leave prior state unchanged. Lookup must never bypass booking/start guards.
- [ ] Replace remaining raw plan/stage entry and therapist UUID labels without weakening #106 selection, time validation or recovery behaviour. Test stale searches/pages, input changes, retries, session expiry and no POST on read retry.
- [ ] Run keyboard, Unicode and overflow checks at both viewports; add an actual browser → Go → PostgreSQL booking selector journey. Keep mocked checks separately labelled.
- [ ] Run required repository CI; attach setup, expected/actual outcomes, tester/date/final SHA/environment/evidence. Obtain B/F review before closing SCH-05 or AT06/07/15.

## Review record

| Item | Status |
| --- | --- |
| C source/ownership inspection and proposed DTO/routes/errors/pagination | Drafted 29 November 2026 |
| Four separately saved Figma states | Drafted; ready/failure screenshots visually inspected |
| Original Figma page root inventory | 49 root IDs/names/positions/dimensions unchanged before/after drafting |
| Synthetic-development permission decision | Explicitly allowed by the user on 29 November 2026; exact scope recorded above |
| A API/access review; B clinical projection/record-scope review | Pending; no external message sent |
| F design/accessibility review | Pending; implementation and authored tests are supplied separately |

Implementation, local checks and authored PostgreSQL/full-stack tests support the review packet. Shared SET-06/UI-03, independent review, clinic policy and AT acceptance remain open.
