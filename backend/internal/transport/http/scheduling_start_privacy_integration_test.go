//go:build integration

package http

import (
	"net/http"
	"strings"
	"testing"
)

func TestSchedulingStartRecordPrivacyIntegration(t *testing.T) {
	for _, state := range []string{"active", "held", "cancelled", "completed", "unapproved", "noncurrent"} {
		t.Run(state, func(t *testing.T) {
			f := newDeliveryHTTPFixture(t)
			switch state {
			case "held", "cancelled", "completed":
				if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET status=$2 WHERE id=$1`, f.booked[0].PlanID, state); err != nil {
					t.Fatal(err)
				}
			case "unapproved":
				if _, err := f.pool.Exec(t.Context(), `UPDATE plan_stages SET status='pending',approved_by=NULL,approved_at=NULL WHERE id=$1`, f.booked[0].StageID); err != nil {
					t.Fatal(err)
				}
			case "noncurrent":
				if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET current_stage_ordinal=2 WHERE id=$1`, f.booked[0].PlanID); err != nil {
					t.Fatal(err)
				}
			}
			before := f.snapshot(t)
			path := "/api/v1/sessions/" + f.booked[0].ID + "/start"
			for _, actor := range []deliveryActor{f.other, f.admin, f.clinician} {
				response := protectedRequest(f.router, http.MethodPost, path, actor.token, actor.csrf, "")
				if response.Code != http.StatusNotFound {
					t.Fatalf("unrelated actor learned clearance: state=%s status=%d", state, response.Code)
				}
				for _, private := range []string{f.booked[0].ID, f.booked[0].PatientID, f.booked[0].PlanID, f.booked[0].StageID} {
					if strings.Contains(response.Body.String(), private) {
						t.Fatal("denial disclosed a record reference")
					}
				}
			}
			if f.snapshot(t) != before {
				t.Fatal("rejected start changed session/audit state")
			}
			if state != "active" {
				response := protectedRequest(f.router, http.MethodPost, path, f.assigned.token, f.assigned.csrf, "")
				if response.Code != http.StatusConflict || f.snapshot(t) != before {
					t.Fatal("assigned start bypassed clearance or changed history")
				}
			}
		})
	}
}
