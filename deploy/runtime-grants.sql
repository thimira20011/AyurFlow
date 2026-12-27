-- Run with psql -v ON_ERROR_STOP=1 -v app_role=ayurflow_app -v schema=public
-- as the migration owner, AFTER migrations and BEFORE starting the API.
-- Roles/schema must already exist; this script never sets passwords.
BEGIN;
REVOKE ALL ON SCHEMA :"schema" FROM PUBLIC;
GRANT USAGE ON SCHEMA :"schema" TO :"app_role";
REVOKE ALL ON ALL TABLES IN SCHEMA :"schema" FROM :"app_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA :"schema" FROM :"app_role";

-- Tables where application legitimately deletes rows (role reassignment,
-- throttle cleanup, cleared identity, draft invoice lines, recipe updates).
GRANT SELECT, INSERT, UPDATE, DELETE ON
    :"schema".staff_roles,
    :"schema".auth_login_attempts,
    :"schema".patient_identities,
    :"schema".invoice_items,
    :"schema".recipe_ingredients
TO :"app_role";

-- Tables that support updates but retain history (no DELETE grant).
GRANT SELECT, INSERT, UPDATE ON
    :"schema".staff_accounts,
    :"schema".staff_sessions,
    :"schema".patients,
    :"schema".consultations,
    :"schema".invoices,
    :"schema".patient_clinician_assignments,
    :"schema".care_plans,
    :"schema".plan_stages,
    :"schema".botanical_items,
    :"schema".stock_batches,
    :"schema".clinic_rooms,
    :"schema".resource_availability,
    :"schema".therapy_sessions,
    :"schema".recipes,
    :"schema".preparations
TO :"app_role";

-- Append-only history tables (SELECT, INSERT only — no UPDATE or DELETE).
GRANT SELECT, INSERT ON
    :"schema".audit_events,
    :"schema".consultation_addenda,
    :"schema".receipts,
    :"schema".plan_decisions,
    :"schema".preparation_snapshot_items,
    :"schema".batch_consumptions,
    :"schema".consumption_operations
TO :"app_role";

GRANT SELECT ON :"schema".roles TO :"app_role";
GRANT USAGE ON SEQUENCE :"schema".audit_events_id_seq TO :"app_role";
GRANT USAGE ON SEQUENCE :"schema".patient_registry_numbers TO :"app_role";
-- No schema_migrations, DDL, TRUNCATE, ownership or automatic future-table grants.
COMMIT;
