# Member C branch update — 2 January 2027

Updated branch: `codex/member-c-acceptance-handover`. Previous local head: `72a652116fb85366eff51114b985171bb621aa6d`. Fetched all origin branch updates with pruning, fast-forwarded to the existing remote branch (`041b640`), then fast-forwarded to current dev `f36c4767690a0fbb28929bf695549ced9d0e2928`. Both updates completed without conflicts. The working tree was clean before synchronization. This records the changes received from teammates; it does not attribute those changes to Member C.

## Recent merged work received

| PR | Change received | Effect |
| --- | --- | --- |
| [#109](https://github.com/thimira20011/AyurFlow/pull/109) | Real scheduling browser journey and lookup policy boundaries | Booking/reschedule/assigned delivery, Unicode observations, reception privacy, mixed roles/revocation and range/cursor tests are now on dev |
| [#110](https://github.com/thimira20011/AyurFlow/pull/110) | Start record-access privacy correction | Therapist assignment is checked before clearance-dependent outcomes; locked-row recheck remains |
| [#111](https://github.com/thimira20011/AyurFlow/pull/111) | C acceptance/handover packet | Technical evidence matrix, contribution log, QA examples and B-module source review are merged; historical pending-PR statements describe their preparation time |
| [#112](https://github.com/thimira20011/AyurFlow/pull/112) | Modern project documentation | Shared project documentation updated |
| [#113](https://github.com/thimira20011/AyurFlow/pull/113) | Inventory traceability and stock reports | Cursor-based bidirectional traceability and stock availability reporting updates |
| [#114](https://github.com/thimira20011/AyurFlow/pull/114) | Inventory screens | Updated inventory/preparation/report interfaces and browser coverage |
| [#115](https://github.com/thimira20011/AyurFlow/pull/115) | Inventory AT08–AT11 verification | Added inventory verification evidence and tests; clinic/reviewer acceptance remains distinct |
| [#117](https://github.com/thimira20011/AyurFlow/pull/117) | Pre-submission audit hardening | Cross-module security, transaction/history, validation, performance and deployment changes |
| [#118](https://github.com/thimira20011/AyurFlow/pull/118) | Standard project documentation | Root/backend/frontend/database READMEs, SECURITY.md and database/security documentation |

## Important technical changes to understand

- Scheduling now includes resource-window lock-order hardening and role-scope changes. The UI identifies clinician patient-session views, and scheduling error handling was updated. Re-read current service code before extending old scheduling assumptions.
- Authentication/session work includes login rate limiting, password verification outside database transactions, session maintenance/CSRF handling and HTTP security protections. See [security architecture](security.md); do not substitute old policy defaults for explicit configuration.
- New forward-only migrations `000018_immutability_and_constraints.up.sql` and `000019_performance_indexes.up.sql` add history/constraint protection and query indexes across modules, including scheduling availability/session windows. Operators must review and apply pending migrations through the normal runner; fetching code alone does not migrate a database. Do not edit already applied migrations.
- The backend Go requirement and CI toolchain are now **1.27.5**, with updated Go dependencies. Historical evidence naming 1.27.4 remains tied to its old tested version. Read current [backend setup](../backend/README.md) before local verification.
- Frontend shared API/session code, validation, page/error handling and inventory/billing/clinical interfaces changed. The paper image is now `frontend/public/brand/paper.webp`; old paper.png and unused JPEG assets were removed. New work must use the current asset paths.
- CI/deployment configuration and container files changed. New documentation includes [database guidance](database.md), [security architecture](security.md), [security reporting](../SECURITY.md) and [frontend setup](../frontend/README.md).

## Validation and remaining work

- [x] Fetch all origin references and inspect branch/dev history and changed files.
- [x] Preserve remote branch changes before updating from dev; both operations fast-forwarded with no conflict resolution or history rewrite.
- [x] Source-check the summary against merge history, scheduling/inventory changes, migration files, go.mod and current CI configuration.
- [x] Run `git diff --check` and relative document file-target checks for this note.
- [ ] Record the new head's CI outcome in the update PR before merge. Historical CI outcomes in the acceptance matrix are not new tests of this snapshot.
- [ ] Independently review and rehearse the current merged workflow with B/F. Clinic approval, real-data authorization, local database setup and documented usability follow-ups are not closed by this synchronization.

No database migrations, deployment, schema edits or clinic-data operations were executed during this update. Local runtime suites were not rerun for this documentation-only addition. The fetched runtime changes are upstream work; their release/readiness status must be evaluated using their own evidence and current CI.
