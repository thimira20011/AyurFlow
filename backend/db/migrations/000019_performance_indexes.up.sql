-- Migration 000019: performance indexes for AT14 / Neon pilot queries,
-- unindexed foreign keys, session/throttle maintenance, and redundant index cleanup.
-- Uses only built-in B-tree and already-installed btree_gist (no CREATE EXTENSION required).

-- Patients & identities search / confirmation indexes
CREATE INDEX patients_display_name_prefix_idx ON patients (lower(display_name) text_pattern_ops, id);
CREATE INDEX patients_birth_phone_idx ON patients (birth_date, phone) WHERE phone IS NOT NULL;
CREATE INDEX patients_birth_postal_idx ON patients (birth_date, postal_code) WHERE postal_code IS NOT NULL;
CREATE INDEX patient_identities_canonical_idx ON patient_identities (canonical_value);
DROP INDEX IF EXISTS patients_display_name_id_idx;

-- Scheduling window & FK lookup indexes
CREATE INDEX resource_availability_window_gist_idx ON resource_availability USING gist (tstzrange(starts_at, ends_at, '[)'));
CREATE INDEX therapy_sessions_window_gist_idx ON therapy_sessions USING gist (tstzrange(starts_at, ends_at, '[)'));
CREATE INDEX therapy_sessions_starts_id_idx ON therapy_sessions (starts_at, id);
CREATE INDEX therapy_sessions_plan_stage_idx ON therapy_sessions (plan_id, stage_id);
CREATE INDEX therapy_sessions_plan_status_starts_idx ON therapy_sessions (plan_id, status, starts_at);

-- Inventory, preparation & traceability indexes
CREATE INDEX preparations_session_idx ON preparations (session_id);
CREATE INDEX preparations_session_prepared_idx ON preparations (session_id) WHERE status = 'prepared';
CREATE INDEX stock_batches_received_desc_id_desc_idx ON stock_batches (received_at DESC, id DESC);
CREATE INDEX stock_batches_item_received_desc_idx ON stock_batches (item_id, received_at DESC, id DESC);
CREATE INDEX batch_consumptions_batch_confirmed_desc_idx ON batch_consumptions (batch_id, confirmed_at DESC, preparation_id DESC);

-- Billing pagination & outstanding report indexes
DROP INDEX IF EXISTS invoices_patient_idx;
CREATE INDEX invoices_patient_created_desc_idx ON invoices (patient_id, created_at DESC, id DESC);
CREATE INDEX invoices_issued_outstanding_idx ON invoices (issued_at ASC, id ASC) INCLUDE (patient_id, total_minor_units) WHERE status = 'issued';
DROP INDEX IF EXISTS receipts_operation_idx;

-- Session & login-throttle maintenance indexes + redundant audit index cleanup
CREATE INDEX staff_sessions_expires_at_idx ON staff_sessions (expires_at);
CREATE INDEX staff_sessions_active_staff_idx ON staff_sessions (staff_id) WHERE revoked_at IS NULL;
CREATE INDEX auth_login_attempts_blocked_until_idx ON auth_login_attempts (blocked_until) WHERE blocked_until IS NOT NULL;
CREATE INDEX auth_login_attempts_window_started_idx ON auth_login_attempts (window_started_at);
DROP INDEX IF EXISTS audit_events_object_idx;
