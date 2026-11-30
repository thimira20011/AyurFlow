# Member C verification extension — 30 November 2026

TASK-SCH-05/SCH-06; supports AT06/07/13/15. Owner C; B reviews scheduling/clinical behaviour; F reviews UI integration. Synthetic records only. This record distinguishes authored cases from their execution. Final commit, CI jobs and actual outcomes belong in the associated PR or the Member C closeout record; no pass follows from source alone.

## Authored cases

`frontend/tests/fullstack/scheduling-lookups.spec.ts` extends the existing real HTTPS/browser/Go/PostgreSQL booking journey to reschedule through the screen, verify immutable patient/plan/stage links and the committed new time/version, then use a separate authenticated therapist browser context to start and complete delivery. It verifies the saved Unicode observations/version and refreshes reception's screen to confirm completed state without observation disclosure or a reschedule control. No API responses are mocked. Account provisioning, clinical prerequisites and the isolated future date remain synthetic fixture setup. Starting a future session exercises current source behaviour, not real-world early-treatment permission.

`backend/internal/transport/http/scheduling_lookup_policy_integration_test.go` adds real database/HTTP checks for billing, dispensary and report-only denial; explicit receptionist mixed-role access followed by role revocation on the same session; disabled receptionist denial; both half-open overlap boundaries; 31-day acceptance/32-day and zero-duration rejection; nil cursors; duplicate availability windows without duplicate therapist results; and unchanged session/audit snapshots for reads/denials.

## Reproduce and record

Use the pinned toolchains and [disposable full-stack setup](../../frontend/tests/fullstack/README.md). Run `npm run lint`, `npm run typecheck`, and `npm run test:fullstack -- scheduling-lookups.spec.ts` from frontend. For the protected HTTP case, run `go test -tags=integration -count=1 ./internal/transport/http -run TestSchedulingLookupPolicyBoundariesIntegration` from backend with an explicitly disposable TEST_DATABASE_URL. Never use a real-data database or downgrade toolchain pins to force execution.

Expected results: one moved booking retaining its clinical identity, two assigned-therapist delivery transitions, unchanged observations/version on protected reception reads, safe role denial and complete bounded resource predicates. Record actual outcome, tester/date, commit, environment and redacted job/evidence links. A failed fixture or test remains a failure until corrected and rerun.

Local lint and typecheck passed on 30 November 2026. Go 1.27.4 and PostgreSQL/psql are unavailable locally (installed Go 1.26.2; no Docker/psql on PATH), so database and full-stack execution require CI. Independent review, a named-member staff rehearsal and full AT acceptance remain open.
