# Member C contribution log

Prepared 30 November 2026 for semester submission. Member C is confirmed; student name/ID and lecturer-required report format are not supplied. This is an agent-assisted work inventory for the member to verify, personalize and explain, not a claim that the student manually authored every line or that existing team code is theirs.

GitHub PR metadata was checked on 30 November. Final PR heads can include reviewer/team edits; use the PR diff and commits for exact attribution. Do not count inherited module code or cherry-picked security fixes as original feature authorship.

| PR | Contribution prepared for Member C | What to explain / evidence |
| --- | --- | --- |
| [#83](https://github.com/thimira20011/AyurFlow/pull/83) | Execution checklist, repository baseline and toolchain blockers | Module ownership, implemented versus unverified, why missing local prerequisites were recorded honestly |
| [#84](https://github.com/thimira20011/AyurFlow/pull/84) | Synchronize an existing shared Go security patch into the branch | Integration contribution; original shared security fix is not claimed as C's feature |
| [#85](https://github.com/thimira20011/AyurFlow/pull/85) | Source-verified scheduling contract/review handoffs | Routes, permissions, audit, resource/clinical IDs and remaining decisions |
| [#86](https://github.com/thimira20011/AyurFlow/pull/86) | Independent room/therapist booking races and adjacent-boundary tests | Why two exclusion constraints and real database concurrency are necessary |
| [#95](https://github.com/thimira20011/AyurFlow/pull/95) | Controlled availability-versus-booking interleavings | Observe lock waits, valid winning states, retained coverage/audit consistency |
| [#99](https://github.com/thimira20011/AyurFlow/pull/99) | Atomic reschedule integrity and competing-version tests; conflict resolution | Preserve original booking on conflict; retain both sides' evidence when resolving docs conflicts |
| [#100](https://github.com/thimira20011/AyurFlow/pull/100) | Start/hold/cancel races and real-adapter audit rollback | Plan-before-session lock order and all-or-nothing clinical/session effects |
| [#104](https://github.com/thimira20011/AyurFlow/pull/104) | Protected delivery HTTP permissions, lifecycle, Unicode and privacy assertions | Role plus assignment, CSRF, immutable delivery and observation-safe audit |
| [#105](https://github.com/thimira20011/AyurFlow/pull/105) | Figma-referenced schedule loading/empty/error recovery | Date/request generations, retained drafts, read-only retry and uncertain write outcomes |
| [#106](https://github.com/thimira20011/AyurFlow/pull/106) | Explicit patient name/code selection | Correct record choice, plan/stage clearing on patient change, keyboard and stale-search protection |
| [#107](https://github.com/thimira20011/AyurFlow/pull/107) | Minimal stage/therapist projections and linked selectors under explicit synthetic authorization | Projection versus full record access, page cursors, authoritative transaction rechecks, actual selector browser journey |
| [#108](https://github.com/thimira20011/AyurFlow/pull/108) | Staff guide and seven-minute synthetic demonstration script | Reproducible steps, role separation, errors/limitations, pending named-member rehearsal |
| [#109](https://github.com/thimira20011/AyurFlow/pull/109) | Live reschedule/delivery browser coverage and lookup role/range boundary cases | 16/16 CI checks passed at bcb40ca; 26 real full-stack cases include extended journey |
| [#110](https://github.com/thimira20011/AyurFlow/pull/110) | Fix clearance-dependent Start error disclosure to unrelated therapists | Identify record-scope ordering defect, filter preview by assignment, retain locked-row authorization and lock order; execution/review in PR |

PRs #83–108 were merged when metadata was checked. #109/#110 were open at preparation; verify their live state before describing them as merged. The acceptance/handover packet's own branch/PR is recorded in its eventual PR metadata, not assigned a guessed number here.

## Understanding the module

Reception records separate room/therapist availability windows, chooses a patient and its eligible current stage, and submits IDs through the Next.js `/api/v1` proxy to Go/Gin. Go rechecks active roles, patient/plan/stage links, clinical eligibility and covering windows inside a PostgreSQL transaction. Independent room/therapist exclusion constraints arbitrate concurrent overlaps. Critical audit insertion shares that transaction. Reschedule locks and checks the current version; failed allocation/audit leaves prior state intact.

An assigned therapist's Start uses B's current-stage clearance inside the same transaction; clinical plan locks precede session locks. Completion records Unicode observations without copying their body into audit metadata. B's hold/cancel actions and C's cancellation adapter coordinate future unstarted sessions while preserving running/completed history. D owns preparation/consumption and E owns billing; a booked session or paid invoice is not clinical clearance.

## Submission checklist for the student

- [ ] Add student name/ID and confirm lecturer rules for individual branches, contribution reports and attribution of assistance.
- [ ] Read and explain the PRs above; distinguish your understanding/manual work from generated code and existing team implementation.
- [ ] Add actual reviews, rehearsal dates, feedback and retests; do not invent hours, attendance, clinic sign-off or another member's approval.
- [ ] Link the [technical acceptance matrix](evidence/member-c-acceptance-matrix-2026-11-30.md), [B-module source review](audits/member-c-clinical-review-2026-11-30.md), [QA examples](qa/member-c-examples.md) and [guide](guides/member-c-scheduling.md).
- [ ] Record open limitations and required A/B/F/clinic handoffs. Protect all credentials and real patient data.
