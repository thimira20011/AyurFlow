-- Migration 000018: database-level immutability triggers, constraint hardening,
-- and TRUNCATE protection across billing, clinical, scheduling, and inventory history.
-- Forward-only migration; does not modify applied migrations 000001-000017.

-- 1. Billing immutability triggers (invoices, invoice_items, receipts) ------
CREATE FUNCTION protect_billing_history() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    parent_status text;
    target_invoice uuid;
BEGIN
    IF TG_TABLE_NAME = 'receipts' THEN
        IF TG_OP IN ('UPDATE', 'DELETE') THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'posted receipts are immutable';
        END IF;
        SELECT status INTO parent_status FROM invoices WHERE id = NEW.invoice_id FOR SHARE;
        IF parent_status IS DISTINCT FROM 'issued' THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'receipts may only be posted against issued invoices';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'invoices' THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'invoices cannot be deleted';
        END IF;
        IF TG_OP = 'UPDATE' THEN
            IF OLD.status IN ('issued', 'void') THEN
                RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'issued and void invoices are immutable';
            END IF;
            IF NEW.id <> OLD.id OR NEW.patient_id <> OLD.patient_id OR NEW.created_at <> OLD.created_at THEN
                RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'invoice identity fields are immutable';
            END IF;
            IF NEW.status = 'issued' AND (NEW.total_minor_units IS NULL OR NEW.total_minor_units <= 0) THEN
                RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'issued invoices require a positive total';
            END IF;
            IF NEW.status = 'void' AND NEW.issued_by IS NOT NULL THEN
                RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'void invoices cannot record issued_by';
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'invoice_items' THEN
        IF TG_OP = 'DELETE' THEN
            target_invoice := OLD.invoice_id;
        ELSE
            target_invoice := NEW.invoice_id;
        END IF;
        SELECT status INTO parent_status FROM invoices WHERE id = target_invoice FOR SHARE;
        IF parent_status IS DISTINCT FROM 'draft' THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'invoice lines are immutable once an invoice is issued or void';
        END IF;
        IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.invoice_id <> OLD.invoice_id) THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'invoice line identity is immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER invoices_history_guard
BEFORE UPDATE OR DELETE ON invoices
FOR EACH ROW EXECUTE FUNCTION protect_billing_history();

CREATE TRIGGER invoice_items_history_guard
BEFORE INSERT OR UPDATE OR DELETE ON invoice_items
FOR EACH ROW EXECUTE FUNCTION protect_billing_history();

CREATE TRIGGER receipts_history_guard
BEFORE INSERT OR UPDATE OR DELETE ON receipts
FOR EACH ROW EXECUTE FUNCTION protect_billing_history();

-- 2. Patch clinical care_plans & plan_stages immutability guard -------------
CREATE OR REPLACE FUNCTION reject_terminal_plan_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    plan_status text;
    target_plan uuid;
BEGIN
    IF TG_TABLE_NAME = 'care_plans' THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'care plans cannot be deleted';
        END IF;
        IF OLD.status IN ('completed', 'cancelled') THEN
            RAISE EXCEPTION 'terminal care plans are immutable';
        END IF;
        IF NEW.id <> OLD.id OR NEW.patient_id <> OLD.patient_id OR
           NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at THEN
            RAISE EXCEPTION 'care plan identity fields are immutable';
        END IF;
        IF OLD.status <> 'draft' AND NEW.status = 'draft' THEN
            RAISE EXCEPTION 'started care plans cannot revert to draft';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.status = 'completed' THEN
        RAISE EXCEPTION 'completed care plan stages are immutable';
    END IF;
    IF TG_OP = 'DELETE' THEN
        target_plan := OLD.plan_id;
    ELSE
        target_plan := NEW.plan_id;
    END IF;
    SELECT status INTO plan_status FROM care_plans
        WHERE id = target_plan FOR UPDATE;
    IF plan_status IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION 'terminal care plan stages are immutable';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

-- 3. Patch scheduling therapy_sessions guard (forbid in_progress reversal) --
CREATE OR REPLACE FUNCTION protect_therapy_session_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'therapy session history cannot be deleted';
    END IF;
    IF OLD.status IN ('completed', 'cancelled') OR
       NEW.patient_id <> OLD.patient_id OR NEW.plan_id <> OLD.plan_id OR NEW.stage_id <> OLD.stage_id OR
       NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at OR
       (OLD.status = 'in_progress' AND (
           NEW.status NOT IN ('in_progress', 'completed') OR
           NEW.started_at IS DISTINCT FROM OLD.started_at OR
           NEW.starts_at <> OLD.starts_at OR NEW.ends_at <> OLD.ends_at OR
           NEW.room_id <> OLD.room_id OR NEW.therapist_id <> OLD.therapist_id
       )) THEN
        RAISE EXCEPTION 'therapy session history is immutable';
    END IF;
    RETURN NEW;
END;
$$;

-- 4. Patch inventory retention guard (blocked deduction + deactivated fields)
CREATE OR REPLACE FUNCTION enforce_inventory_batch_retention() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'inventory catalog and stock batch records cannot be deleted';
    END IF;

    IF TG_TABLE_NAME = 'botanical_items' AND TG_OP = 'UPDATE' THEN
        IF NEW.id <> OLD.id OR NEW.code <> OLD.code OR NEW.base_unit <> OLD.base_unit OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'botanical item identity and base unit are immutable';
        END IF;
        IF NOT OLD.active AND (
            NEW.active OR
            NEW.deactivated_reason IS DISTINCT FROM OLD.deactivated_reason OR
            NEW.deactivated_by IS DISTINCT FROM OLD.deactivated_by OR
            NEW.deactivated_at IS DISTINCT FROM OLD.deactivated_at
        ) THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'deactivated botanical items cannot be reactivated or have deactivation metadata rewritten';
        END IF;
    END IF;

    IF TG_TABLE_NAME = 'stock_batches' AND TG_OP = 'UPDATE' THEN
        IF NEW.id <> OLD.id OR NEW.item_id <> OLD.item_id OR NEW.batch_reference <> OLD.batch_reference OR
           NEW.received_grams <> OLD.received_grams OR NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
           NEW.received_by <> OLD.received_by OR NEW.received_at <> OLD.received_at THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'stock batch receipt attributes are immutable';
        END IF;
        IF OLD.blocked AND (
            NOT NEW.blocked OR
            NEW.block_reason <> OLD.block_reason OR
            NEW.blocked_by <> OLD.blocked_by OR
            NEW.blocked_at <> OLD.blocked_at OR
            NEW.remaining_grams <> OLD.remaining_grams
        ) THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'blocked stock batches cannot be unblocked, rewritten, or deducted';
        END IF;
        IF NEW.remaining_grams > OLD.remaining_grams THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'stock batch remaining grams cannot be increased after receipt';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- 5. Protect clinical assignment history against deletion or un-revocation --
CREATE FUNCTION protect_assignment_history() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'clinical assignment history cannot be deleted';
    END IF;
    IF NEW.id <> OLD.id OR NEW.patient_id <> OLD.patient_id OR NEW.clinician_id <> OLD.clinician_id OR
       NEW.granted_by <> OLD.granted_by OR NEW.granted_at <> OLD.granted_at THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'clinical assignment grant metadata is immutable';
    END IF;
    IF OLD.revoked_at IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'revoked clinical assignments are immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER patient_clinician_assignments_history_guard
BEFORE UPDATE OR DELETE ON patient_clinician_assignments
FOR EACH ROW EXECUTE FUNCTION protect_assignment_history();

-- 6. Schema-level single consumption confirmation per preparation -----------
ALTER TABLE consumption_operations
    ADD CONSTRAINT consumption_operations_preparation_unique UNIQUE (preparation_id);

-- 7. Block TRUNCATE on all remaining clinical, operational & financial logs -
CREATE FUNCTION reject_history_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'historical clinic records cannot be truncated';
END;
$$;

CREATE TRIGGER patients_no_truncate BEFORE TRUNCATE ON patients FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER patient_clinician_assignments_no_truncate BEFORE TRUNCATE ON patient_clinician_assignments FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER care_plans_no_truncate BEFORE TRUNCATE ON care_plans FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER plan_stages_no_truncate BEFORE TRUNCATE ON plan_stages FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER plan_decisions_no_truncate BEFORE TRUNCATE ON plan_decisions FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER botanical_items_no_truncate BEFORE TRUNCATE ON botanical_items FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER stock_batches_no_truncate BEFORE TRUNCATE ON stock_batches FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER therapy_sessions_no_truncate BEFORE TRUNCATE ON therapy_sessions FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER preparations_no_truncate BEFORE TRUNCATE ON preparations FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER preparation_snapshot_items_no_truncate BEFORE TRUNCATE ON preparation_snapshot_items FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER batch_consumptions_no_truncate BEFORE TRUNCATE ON batch_consumptions FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER consumption_operations_no_truncate BEFORE TRUNCATE ON consumption_operations FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER invoices_no_truncate BEFORE TRUNCATE ON invoices FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER invoice_items_no_truncate BEFORE TRUNCATE ON invoice_items FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
CREATE TRIGGER receipts_no_truncate BEFORE TRUNCATE ON receipts FOR EACH STATEMENT EXECUTE FUNCTION reject_history_truncate();
