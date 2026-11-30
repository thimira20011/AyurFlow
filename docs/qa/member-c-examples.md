# Member C synthetic scheduling examples — SET-03 / QA-01

Prepared 30 November 2026; C supplies cases, B reviews scheduling/clinical behaviour, F coordinates the shared fixture and A reviews QA-01. These are reusable examples, not a new execution result. Use the [staff demo](member-c-scheduling-demo.md) and [execution matrix](../evidence/member-c-acceptance-matrix-2026-11-30.md) for procedure and recorded evidence.

Choose a future clinic date at least three days after setup. All times below are Asia/Colombo. Allocate fresh resource codes so existing rehearsals do not conflict. Never reset a shared database to fit a scenario. P1/P2 are synthetic registered patients, each with its own active plan and approved current stage prepared by its assigned clinician. R1/R2 are active rooms; T1/T2 are active therapist accounts. Record actual generated UUIDs privately; fixture labels are not API IDs. Provide each resource one covering window 09:00–13:00.

Run independent rows from fresh fixtures or explicitly identify their retained prior state. The known P1 baseline booking is 10:00–10:30 in R1 with T1. A successful mutation must have its matching audit; rejected mutations must preserve prior committed records and emit no successful business mutation audit.

| Case | Setup/action | Expected result | Evidence/owner |
| --- | --- | --- | --- |
| C-01 | Book P1, its own current stage, R1/T1 at 10:00–10:30 | 201, exact linked IDs/UTC instants and one booking audit | C; real selector journey |
| C-02 | Concurrently book the same R1 window with different therapists | Exactly one 201 and one 409; one allocation/audit | C; independent resource race suite |
| C-03 | Concurrently book the same T1 window in different rooms | Exactly one winner, one conflict; no losing audit | C; independent resource race suite |
| C-04 | Concurrent bookings in R1/T1 and R2/T2, same time | Both succeed; no false shared-resource conflict | C |
| C-05 | With baseline, book R1/T1 at 10:30–11:00; also test adjacency before the baseline | Adjacent half-open intervals accepted in both directions | C |
| C-06 | Book 08:30–09:30 or select inactive/missing therapist or room | Rejected; no allocation/audit; do not silently split coverage windows | C |
| C-07 | Move a future booked session into a conflicting room-only or therapist-only slot | 409; original full row/version/allocation retained | C |
| C-08 | Two reschedules use the same version and different free slots | One commit/version increment and one conflict; one reschedule audit | C |
| C-09 | Edit availability so a booked session loses covering room or therapist window, including a controlled race with booking | Only a state retaining valid committed coverage may win; rejected mutation rolls back | C |
| C-10 | Attempt booking with P2 and P1's plan/stage | Reject cross-patient chain; no partial booking | B/C |
| C-11 | Assigned therapist starts with held, cancelled, completed, noncurrent or unapproved plan/stage | 409; no session change; no invoice-based override | B/C |
| C-12 | Unrelated therapist starts another therapist's session for each clinical state | Generic 404 regardless of clearance; no identifiers or audit change | C; privacy regression PR #110 |
| C-13 | Start wins before hold; assigned therapist completes during hold | Delivery history retained; completion allowed under documented rule | B/C controlled race suite |
| C-14 | Hold/cancel wins before a new start; cancel future unstarted bookings | New start blocked; cancelled/future and retained delivered history consistent | B/C |
| C-15 | Force mutation audit insertion failure in disposable test schema | Entire mutation rolls back; retry only after restoring the isolated test trigger | C/A QA-04; never inject this into shared deployment |
| C-16 | Assigned therapist records synthetic Sinhala/Tamil observation; reception refreshes | Exact Unicode delivery saved, observations hidden from reception and audit metadata | C/A/F |
| C-17 | Load >25 eligible stages/therapists and traverse continuation | Complete distinct bounded pages; patient/role/active predicates repeated on every page | C |
| C-18 | Switch patient/date while old reads are pending; lookup/network failure; ambiguous write response | No obsolete choices/date; read-only retry; no blind duplicate mutation | C/F |

For F's QA-03 fixture, preserve this join: patient → signed consultation → active plan → approved current stage → booked/started/completed session → D's preparation/actual consumption → E's invoice/receipt. Scheduling completion alone does not prove preparation consumption, stage advancement or payment. Use the [existing integrated fixture](patient-to-receipt-fixture.md); do not create a parallel clinical/stock/billing policy.

Handoffs prepared: F gets case labels/expected outcomes; B gets eligibility/hold/completion questions; A gets permission/audit links; D gets the preparation-evidence review question. Actual recipient acknowledgement, clinic UAT and named-member rehearsal are pending; no external message was sent by preparing this file.
