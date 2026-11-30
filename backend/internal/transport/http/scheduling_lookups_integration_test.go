//go:build integration

package http

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"
	"time"

	"ayurflow/backend/internal/authorization"
	"ayurflow/backend/internal/patients"
	"ayurflow/backend/internal/scheduling"
)

func TestSchedulingBookingLookupsIntegration(t *testing.T) {
	f := newDeliveryHTTPFixture(t)
	patient := f.booked[0].PatientID
	stages := "/api/v1/scheduling/booking-stages?patientId=" + patient
	start, end := f.booked[0].StartsAt, f.booked[1].EndsAt
	therapists := "/api/v1/scheduling/therapists?" + url.Values{"start": {start.Format(time.RFC3339)}, "end": {end.Format(time.RFC3339)}}.Encode()
	read := func(path, token string, want int) map[string]json.RawMessage {
		t.Helper()
		response := protectedRequest(f.router, http.MethodGet, path, token, "", "")
		if response.Code != want {
			t.Fatalf("GET %s status=%d want=%d body=%s", path, response.Code, want, response.Body.String())
		}
		var body map[string]json.RawMessage
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body
	}
	before := f.snapshot(t)
	for _, path := range []string{stages, therapists} {
		read(path, "", http.StatusUnauthorized)
		for _, actor := range []deliveryActor{f.admin, f.assigned, f.other, f.clinician} {
			read(path, actor.token, http.StatusNotFound)
		}
	}
	stageBody := read(stages, f.token, http.StatusOK)
	var options []map[string]json.RawMessage
	if err := json.Unmarshal(stageBody["items"], &options); err != nil || len(options) != 1 || len(options[0]) != 3 {
		t.Fatalf("unexpected stage projection: %s", stageBody["items"])
	}
	for _, key := range []string{"planId", "stageId", "stageLabel"} {
		if _, ok := options[0][key]; !ok {
			t.Fatal("missing projected stage field", key)
		}
	}
	therapistBody := read(therapists, f.token, http.StatusOK)
	var accounts []map[string]json.RawMessage
	if err := json.Unmarshal(therapistBody["items"], &accounts); err != nil || len(accounts) != 1 || len(accounts[0]) != 2 || string(accounts[0]["label"]) != `"delivery-assigned"` {
		t.Fatalf("unexpected therapist projection: %s", therapistBody["items"])
	}
	for _, query := range []string{"", "bad", "00000000-0000-0000-0000-000000000000"} {
		read("/api/v1/scheduling/booking-stages?patientId="+query, f.token, http.StatusUnprocessableEntity)
	}
	read(stages+"&afterPlanId=bad", f.token, http.StatusUnprocessableEntity)
	read(therapists+"&afterId=bad", f.token, http.StatusUnprocessableEntity)
	read("/api/v1/scheduling/booking-stages?patientId=11111111-1111-4111-8111-111111111111", f.token, http.StatusNotFound)
	read("/api/v1/scheduling/therapists?start=bad&end=bad", f.token, http.StatusBadRequest)
	reversed := "/api/v1/scheduling/therapists?" + url.Values{"start": {end.Format(time.RFC3339)}, "end": {start.Format(time.RFC3339)}}.Encode()
	read(reversed, f.token, http.StatusUnprocessableEntity)
	if f.snapshot(t) != before {
		t.Fatal("lookups changed business or audit state")
	}
	// An approved future stage must not be offered before the plan advances.
	if _, err := f.pool.Exec(t.Context(), `UPDATE plan_stages SET status='approved',approved_by=$2,approved_at=clock_timestamp()
		WHERE plan_id=$1 AND ordinal=2`, f.booked[0].PlanID, f.clinician.id); err != nil {
		t.Fatal(err)
	}
	if string(read(stages, f.token, http.StatusOK)["items"]) != string(stageBody["items"]) {
		t.Fatal("future stage appeared in current-stage lookup")
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE plan_stages SET status='pending',approved_by=NULL,approved_at=NULL WHERE id=$1`, f.booked[0].StageID); err != nil {
		t.Fatal(err)
	}
	if string(read(stages, f.token, http.StatusOK)["items"]) != "[]" {
		t.Fatal("unapproved current stage remained selectable")
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE plan_stages SET status='approved',approved_by=$2,approved_at=clock_timestamp() WHERE id=$1`, f.booked[0].StageID, f.clinician.id); err != nil {
		t.Fatal(err)
	}
	// A different existing patient must not receive the first patient's stage,
	// including when using its plan UUID as a continuation cursor.
	var input patients.RegistrationInput
	if err := json.Unmarshal([]byte(`{"displayName":"Synthetic other patient","birthDate":"1991-04-12","gender":"UNDISCLOSED","phone":"+94770000102"}`), &input); err != nil {
		t.Fatal(err)
	}
	other, err := patients.NewService(f.pool, &authorization.PatientPolicy{}).Create(t.Context(), f.actor, input)
	if err != nil {
		t.Fatal(err)
	}
	empty := read("/api/v1/scheduling/booking-stages?patientId="+other.ID+"&afterPlanId="+f.booked[0].PlanID, f.token, http.StatusOK)
	if string(empty["items"]) != "[]" || string(empty["nextAfterPlanId"]) != "null" {
		t.Fatal("cross-patient cursor disclosed stages")
	}
	for _, status := range []string{"held"} {
		if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET status=$2 WHERE id=$1`, f.booked[0].PlanID, status); err != nil {
			t.Fatal(err)
		}
		body := read(stages, f.token, http.StatusOK)
		if string(body["items"]) != "[]" {
			t.Fatal("noneligible plan returned", status)
		}
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET status='active' WHERE id=$1`, f.booked[0].PlanID); err != nil {
		t.Fatal(err)
	}
	for _, status := range []string{"cancelled", "completed"} {
		var planID string
		if err := f.pool.QueryRow(t.Context(), `WITH p AS (
			INSERT INTO care_plans(patient_id,status,current_stage_ordinal,created_by,updated_by) VALUES($1,'active',1,$2,$2) RETURNING id)
			INSERT INTO plan_stages(plan_id,ordinal,label,status,approved_by,approved_at)
			SELECT id,1,'Synthetic terminal stage','approved',$2,clock_timestamp() FROM p RETURNING plan_id::text`, patient, f.clinician.id).Scan(&planID); err != nil {
			t.Fatal(err)
		}
		if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET status=$2 WHERE id=$1`, planID, status); err != nil {
			t.Fatal(err)
		}
	}
	if string(read(stages, f.token, http.StatusOK)["items"]) != string(stageBody["items"]) {
		t.Fatal("terminal stage returned")
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE staff_accounts SET active=false WHERE id=$1`, f.assigned.id); err != nil {
		t.Fatal(err)
	}
	if string(read(therapists, f.token, http.StatusOK)["items"]) != "[]" {
		t.Fatal("inactive therapist returned")
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE staff_accounts SET active=true WHERE id=$1`, f.assigned.id); err != nil {
		t.Fatal(err)
	}
	// Target account changes take effect without trusting the caller's session roles.
	if _, err := f.pool.Exec(t.Context(), `DELETE FROM staff_roles WHERE staff_id=$1 AND role_code='therapist'`, f.assigned.id); err != nil {
		t.Fatal(err)
	}
	if string(read(therapists, f.token, http.StatusOK)["items"]) != "[]" {
		t.Fatal("revoked therapist remains selectable")
	}
	if _, err := f.pool.Exec(t.Context(), `INSERT INTO staff_roles(staff_id,role_code) VALUES($1,'therapist')`, f.assigned.id); err != nil {
		t.Fatal(err)
	}
	// Traverse more than one page of real PostgreSQL rows. Each synthetic plan
	// transaction satisfies the deferred current-stage FK and approval constraints.
	for i := 0; i < 27; i++ {
		if _, err := f.pool.Exec(t.Context(), `WITH p AS (
			INSERT INTO care_plans(patient_id,status,current_stage_ordinal,created_by,updated_by)
			VALUES($1,'active',1,$2,$2) RETURNING id)
			INSERT INTO plan_stages(plan_id,ordinal,label,status,approved_by,approved_at)
			SELECT id,1,'Synthetic eligible stage','approved',$2,clock_timestamp() FROM p`, patient, f.clinician.id); err != nil {
			t.Fatal(err)
		}
		if _, err := f.pool.Exec(t.Context(), `WITH a AS (
			INSERT INTO staff_accounts(login_identifier,password_hash) SELECT 'lookup-demo-'||$1::integer::text,password_hash FROM staff_accounts WHERE id=$2 RETURNING id),
			r AS (INSERT INTO staff_roles(staff_id,role_code) SELECT id,'therapist' FROM a)
			INSERT INTO resource_availability(therapist_id,starts_at,ends_at,created_by) SELECT id,$3,$4,$2 FROM a`, i, f.actor, start, end); err != nil {
			t.Fatal(err)
		}
	}
	for _, kind := range []string{"stage", "therapist"} {
		seen := map[string]bool{}
		path := stages
		if kind == "therapist" {
			path = therapists
		}
		for pageNumber := 0; pageNumber < 3; pageNumber++ {
			response := protectedRequest(f.router, http.MethodGet, path, f.token, "", "")
			if response.Code != http.StatusOK {
				t.Fatal(response.Code, response.Body.String())
			}
			var ids []string
			var next *string
			if kind == "stage" {
				var page scheduling.BookingStagePage
				if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				for _, item := range page.Items {
					ids = append(ids, item.PlanID)
				}
				next = page.NextAfterPlanID
			} else {
				var page scheduling.TherapistPage
				if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				for _, item := range page.Items {
					ids = append(ids, item.ID)
				}
				next = page.NextAfterID
			}
			if len(ids) > 25 {
				t.Fatal("unbounded page")
			}
			for _, id := range ids {
				if seen[id] {
					t.Fatal("duplicate paged option")
				}
				seen[id] = true
			}
			if next == nil {
				break
			}
			if kind == "stage" {
				path = stages + "&afterPlanId=" + *next
			} else {
				path = therapists + "&afterId=" + *next
			}
		}
		if len(seen) != 28 {
			t.Fatalf("%s pagination returned %d records, want 28", kind, len(seen))
		}
	}
	// Lookup is not clearance: holding after lookup still rejects the real booking.
	if _, err := f.pool.Exec(t.Context(), `UPDATE care_plans SET status='held' WHERE id=$1`, f.booked[0].PlanID); err != nil {
		t.Fatal(err)
	}
	before = f.snapshot(t)
	body, _ := json.Marshal(scheduling.BookRequest{PatientID: patient, PlanID: f.booked[0].PlanID, StageID: f.booked[0].StageID, RoomID: f.booked[0].RoomID, TherapistID: f.assigned.id, StartsAt: start, EndsAt: end})
	response := protectedRequest(f.router, http.MethodPost, "/api/v1/sessions", f.token, f.csrf, string(body))
	if response.Code != http.StatusConflict || f.snapshot(t) != before {
		t.Fatal("lookup bypassed current clearance or changed history")
	}
}
