package scheduling

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// BookingStage deliberately excludes clinical notes, checklists and decisions.
type BookingStage struct {
	PlanID     string `json:"planId"`
	StageID    string `json:"stageId"`
	StageLabel string `json:"stageLabel"`
}

type BookingStagePage struct {
	Items           []BookingStage `json:"items"`
	NextAfterPlanID *string        `json:"nextAfterPlanId"`
}

type TherapistLabel struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type TherapistPage struct {
	Items       []TherapistLabel `json:"items"`
	NextAfterID *string          `json:"nextAfterId"`
}

// BookingStages implements the explicitly approved synthetic-development
// receptionist projection over existing patients, not full clinical read access.
func (s *Service) BookingStages(ctx context.Context, actor, patientID, after string) (BookingStagePage, error) {
	page := BookingStagePage{Items: []BookingStage{}}
	err := pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		if err := requireRole(ctx, tx, actor, "receptionist"); err != nil {
			return err
		}
		if !validUUID(patientID) || (after != "" && !validUUID(after)) {
			return ErrValidation
		}
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM patients WHERE id=$1)`, patientID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return ErrNotFound
		}
		rows, err := tx.Query(ctx, `SELECT p.id::text,s.id::text,s.label
			FROM care_plans p JOIN plan_stages s ON s.plan_id=p.id AND s.ordinal=p.current_stage_ordinal
			WHERE p.patient_id=$1 AND p.status='active' AND s.status='approved'
			AND ($2='' OR p.id>NULLIF($2,'')::uuid) ORDER BY p.id LIMIT 26`, patientID, after)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item BookingStage
			if err := rows.Scan(&item.PlanID, &item.StageID, &item.StageLabel); err != nil {
				return err
			}
			page.Items = append(page.Items, item)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(page.Items) > 25 {
			cursor := page.Items[24].PlanID
			page.NextAfterPlanID = &cursor
			page.Items = page.Items[:25]
		}
		return nil
	})
	return page, err
}

// TherapistLabels is a resource-window projection, never a staff directory or
// a promise of coverage/conflict-free booking for the proposed session.
func (s *Service) TherapistLabels(ctx context.Context, actor string, start, end time.Time, after string) (TherapistPage, error) {
	page := TherapistPage{Items: []TherapistLabel{}}
	err := pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		if err := requireRole(ctx, tx, actor, "receptionist"); err != nil {
			return err
		}
		if start.IsZero() || !end.After(start) || end.Sub(start) > 31*24*time.Hour || (after != "" && !validUUID(after)) {
			return ErrValidation
		}
		rows, err := tx.Query(ctx, `SELECT a.id::text,a.login_identifier FROM staff_accounts a
			WHERE a.active AND EXISTS(SELECT 1 FROM staff_roles r WHERE r.staff_id=a.id AND r.role_code='therapist')
			AND EXISTS(SELECT 1 FROM resource_availability v WHERE v.therapist_id=a.id AND v.starts_at<$2 AND v.ends_at>$1)
			AND ($3='' OR a.id>NULLIF($3,'')::uuid) ORDER BY a.id LIMIT 26`, start.UTC(), end.UTC(), after)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item TherapistLabel
			if err := rows.Scan(&item.ID, &item.Label); err != nil {
				return err
			}
			page.Items = append(page.Items, item)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(page.Items) > 25 {
			cursor := page.Items[24].ID
			page.NextAfterID = &cursor
			page.Items = page.Items[:25]
		}
		return nil
	})
	return page, err
}
