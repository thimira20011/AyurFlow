# Contributing

Start with the [development setup](README.md#quick-start) and [task board](docs/task-board.md). Each change should have one accountable owner and a reviewer.

## Make the change

1. Branch from the current `dev` and keep the change focused on its task. Use the `codex/` prefix for agent-created branches.
2. Check the [implementation plan](docs/implementation-plan.md) and [decision register](docs/decisions.md) before changing shared behavior. Coordinate new migration numbers and shared API contracts with the affected module owners.
3. Update the affected backend, frontend, tests, and documentation together. Add new numbered, forward-only migrations for schema changes. Publish reviewed endpoint changes in [OpenAPI](docs/api/openapi.yaml).
4. Keep protected operations behind backend session, role, and record checks. Use CSRF protection for staff mutations and write critical audit events in the same transaction as the business change. Keep secrets, clinical notes, and real patient data out of Git and test evidence.

## Verify and open a pull request

Run `./scripts/check.ps1` or the relevant commands from the [CI and test guide](docs/ci-and-test-guide.md). Use synthetic fixtures and disposable PostgreSQL for migration, concurrency, and transaction checks.

Open the PR against `dev`. Include the task ID and intended behavior, the checks you ran and their results, any migrations or configuration required, and outstanding review or acceptance steps. Link the [acceptance evidence](docs/testing.md) when the change supports an SRS acceptance test.
