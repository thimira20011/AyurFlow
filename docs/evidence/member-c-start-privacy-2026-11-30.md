# Start record-access privacy — 30 November 2026

SCH-04/SCH-06; SRS scheduling role/record protection and AT07/13 support. C owns the fix; B reviews with A/F security review pending. Source inspection found that an unrelated active therapist's Start request read the session's plan/stage and checked clearance before checking assignment. With an active approved plan this returned generic 404 after assignment rejection, but held/unapproved/noncurrent plans could return 409 first, disclosing clearance-dependent behaviour.

The initial session lookup now filters by validated actor assignment before clinical clearance. The existing locked-session assignment/link recheck remains before mutation, and plan/stage locks still precede session locks. No new permission, migration, public route or clinical rule is introduced.

`TestSchedulingStartRecordPrivacyIntegration` creates isolated real PostgreSQL/authenticated HTTP fixtures for active, held, cancelled, completed, unapproved and noncurrent plan states. Unrelated therapist, administrator-only and clinician-only requests must return generic 404 without record IDs and without session/audit changes. For noneligible states the assigned therapist still receives 409 with no write. Existing race and delivery suites remain required.

Reproduce from backend with an explicitly disposable TEST_DATABASE_URL and pinned Go: `go test -tags=integration -count=1 ./internal/transport/http -run TestSchedulingStartRecordPrivacyIntegration`. Tester: Codex for Member C; date 30 November 2026, Asia/Colombo. Local formatting/source checks run; local Go/PostgreSQL execution is unavailable. Actual CI outcome, final SHA and job links must be attached in the associated PR. Authored assertions are not a passed test or independent acceptance.
