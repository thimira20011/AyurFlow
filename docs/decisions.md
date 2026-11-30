# Pending decisions

All decisions below remain pending; the scaffold makes no clinic approval claim.

On 31 October 2026, Member B supplied the text of `DEC02-AYURFLOW-CLINIC-RULES-REV1.0`, naming M.G.W.M.R.S. Wanasinghe as clinical owner and Dr. Sarah Jenkins as clinic representative, with approval on 2 October and reaffirmation on 15 October 2026. The latest text specifies a mandatory Unicode name, DOB, four-value gender, `+947XXXXXXXX` mobile phone, optional address and NIC/passport, a separate `AYUR-PT-XXXXX` display code, assigned-clinician full-note access, immutable signed consultations, and Preparatory → Primary → Recovery checklists. It supersedes two earlier, conflicting DEC02 descriptions supplied in this conversation. The signed source or clinic meeting record has not been attached, so this is a **user-supplied implementation specification**, not independently verified clinic approval. The exact phone-absent postal fallback remains open for acceptance. Do not represent the matching rule as automatic patient merging.
Member B subsequently selected **administrator** as the role that grants and revokes patient/clinician assignments. This allows a protected assignment workflow without giving administrator-only accounts clinical-note access.

On 1 November 2026, Member B explicitly requested the name + DOB + residential postal-code fallback when phone and national ID are absent. The implementation accepts a normalized postal code as the contact alternative for synthetic registration and restricts fallback confirmation to records with no phone or supplied identity. The exact postal-code format and signed clinic source remain review items; this is not a clinic approval claim.

Member B's [DEC01–02 clinic review record](clinic-rules-review.md) lists the questions and evidence needed to close the first two decisions. It contains no clinic approval yet.

Member D's [DEC03 inventory and preparation review record](inventory-rules-review.md) lists the questions, fixed-precision gram and expiry invariants, and synthetic examples needed to close the dispensary decision before inventory UAT.

Member E's [DEC04 billing review record](billing-rules-review.md) lists the questions, synthetic invariants, and evidence needed to close the billing decision before Sprint 3 acceptance.

For `TASK-SET-02`, Member B has recorded a provisional synthetic-development contract in that review record. The current user directed the planning task to proceed without waiting for clinic signoff. DEC01 and DEC02 remain pending clinic/team decisions for their stated UAT/release gates; the provisional rules must not be represented as clinic-approved or used as real-data authorization.

| ID | Owner / gate | Resolution required |
| --- | --- | --- |
| DEC01 | Team, clinic, supervisor / week 1 | Clinic identity, organization letter, supervisor details, review dates |
| DEC02 | Clinic clinician, B / weeks 1-2 | Patient/consultation fields, identifier normalization, record access, pathway, stage/session completion checks |
| DEC03 | Clinic dispensary, D / before inventory UAT | [Recipe examples, grams conversion, decimal scale, rounding, expiry inclusivity/missing expiry, discrepancy process](inventory-rules-review.md) |
| DEC04 | Clinic billing, E / before Sprint 3 acceptance | [Tariffs, invoice/deposit timing, rounding, receipt fields, external correction process](billing-rules-review.md) |
| DEC05 | Clinic and institution / before real-data pilot | Data authorization, retention, report/export permissions and responsibilities |
| DEC06 | Clinic, A / before handover | Host, funding, backup/key custody, monitoring, restore owner, support contact |
| DEC07 | A and team / Sprint 1 | Session expiry, login throttling, recovery, API action/error conventions |
| DEC08 | Team and clinic / before SRS approval | Resumption/cancellation, assigned therapist start, completion during hold, availability protection and concurrency semantics |

Provisional API prefix: `/api/v1`. Error envelope: `{"error":{"code":"not_found","message":"..."}}`. These technical starter choices require team review alongside DEC07. No session timeout, clinical pathway or stock decimal scale is silently approved here.

## DEC06 synthetic backup choices — 5 November 2026

Member A (THIMIRA) selected private GitHub repository `AyurFlow-backups`, seven daily encrypted backups capped at 48 MiB each, and accepted responsibility for both private-key custody and restore operation. GitHub receives the public age recipient and a dedicated read-only database secret. The private key stays on the operator's computer outside Git, with an independent protected/offline copy still required. The implementation checks freshness daily and fails for backups at least 24 hours old. These settings apply to the synthetic deployment. Account usage, notifications, actual restore evidence, independent key copy and reviewer acceptance must be recorded before OPS-02 closes. Clinic/real-data retention and the remaining DEC06 handover decisions remain pending. See [backup operation instructions](../deploy/backups/README.md).

## DEC07 review packet

### AUTH-04 synthetic staff workflow (26 October 2026)

The user approved administrator-selected initial passwords of at least 15 characters with explicit roles, no self-disable and no self-removal of administrator access. The existing 1024 UTF-8 byte hashing ceiling remains. Role changes and disabling end target sessions and commit with audit events. Recovery, forced first-password change, production credential policy and team/F review remain pending DEC07. No public signup, reactivation or default credentials are approved. See [the staff review packet](api/auth-04-staff.md). This is synthetic-development authorization, not clinic approval or real-data permission. Existing session/throttling settings remain explicitly configured.

### AUTH-03 synthetic-development authorization (24 October 2026)

The user (Member A) explicitly approved the provisional access rules for this implementation: reception can register/search/read/edit demographics; clinical access requires a clinician plus explicit patient assignment; therapist access requires a session assignment; administrator alone has no clinical access. Missing assignment adapters deny access. No assignment-management permission, billing projection or generic audit/report/export permission is approved by this decision. See [the implemented review contract](api/auth-03-contract.md) and [authorization module instructions](../backend/internal/authorization/README.md). This is development authorization with synthetic data only, not clinic approval or closure of DEC02/05.

The user chose to **keep session expiry/throttling settings explicitly configured** rather than adopt draft defaults. DEC07 remains pending team/F review; the auth feature remains disabled unless every existing policy setting is supplied. No recovery policy or production timeout was silently selected.

Member A's [shared API and security contract draft](api/shared-contract.md) lists candidate session, throttling, recovery, CSRF, error and retry conventions with examples and a reviewer table. All DEC07 choices remain **pending** until A and the team record selected values, reviewer names and date here. No auth route or acceptance test may treat the candidate values as approved configuration.


## Scheduling lookup synthetic-development authorization — 29 November 2026

The user (Member C) explicitly selected **"Allow these minimal scheduling lookups"** after reviewing the requested scope: reception may see eligible plan/current-stage IDs and labels, plus active therapist login labels for scheduling. Consultation text, notes, checklists and account-management details stay hidden. This authorizes synthetic-development implementation of the [minimal scheduling projections](api/member-c-booking-lookups.md), with active receptionist checks and existing-patient scope, without borrowing full clinical-plan or administrator staff access. Booking/start transaction checks remain authoritative. Independent A/B/F review, clinic approval, real-data authorization and DEC02/05/07/08 release gates remain open.
