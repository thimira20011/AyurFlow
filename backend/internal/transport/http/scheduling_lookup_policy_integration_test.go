//go:build integration

package http

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"
	"time"
)

func TestSchedulingLookupPolicyBoundariesIntegration(t *testing.T) {
	f := newDeliveryHTTPFixture(t)
	start := f.booked[0].StartsAt
	window := func(a, b time.Time) string {
		return "/api/v1/scheduling/therapists?" + url.Values{"start": {a.Format(time.RFC3339)}, "end": {b.Format(time.RFC3339)}}.Encode()
	}
	paths := []string{"/api/v1/scheduling/booking-stages?patientId=" + f.booked[0].PatientID, window(start, start.Add(time.Hour))}
	read := func(path, token string, want int) []json.RawMessage {
		t.Helper()
		response := protectedRequest(f.router, http.MethodGet, path, token, "", "")
		if response.Code != want {
			t.Fatalf("status=%d want=%d body=%s", response.Code, want, response.Body.String())
		}
		var body struct {
			Items []json.RawMessage `json:"items"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body.Items
	}
	for _, role := range []string{"billing", "dispensary", "report_reader"} {
		var id string
		if err := f.pool.QueryRow(t.Context(), `INSERT INTO staff_accounts(login_identifier,password_hash)
			SELECT $1,password_hash FROM staff_accounts WHERE id=$2 RETURNING id::text`, "lookup-policy-"+role, f.actor).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if _, err := f.pool.Exec(t.Context(), `INSERT INTO staff_roles(staff_id,role_code) VALUES($1,$2)`, id, role); err != nil {
			t.Fatal(err)
		}
		_, token, err := f.sessions.Login(t.Context(), "lookup-policy-"+role, "synthetic-password-for-http-tests", "")
		if err != nil {
			t.Fatal(err)
		}
		before := f.snapshot(t)
		for _, path := range paths {
			read(path, token, http.StatusNotFound)
		}
		if f.snapshot(t) != before {
			t.Fatal("forbidden lookup changed business/audit state")
		}
		// Explicit union of roles: reception grants only this minimal projection.
		// Revocation must affect this same session without relying on cached roles.
		if _, err := f.pool.Exec(t.Context(), `INSERT INTO staff_roles(staff_id,role_code) VALUES($1,'receptionist')`, id); err != nil {
			t.Fatal(err)
		}
		for _, path := range paths {
			if len(read(path, token, http.StatusOK)) != 1 {
				t.Fatal("explicit mixed-role projection missing")
			}
		}
		if _, err := f.pool.Exec(t.Context(), `DELETE FROM staff_roles WHERE staff_id=$1 AND role_code='receptionist'`, id); err != nil {
			t.Fatal(err)
		}
		for _, path := range paths {
			read(path, token, http.StatusNotFound)
		}
	}
	before := f.snapshot(t)
	for _, bounds := range [][2]time.Time{{start.Add(-time.Hour), start}, {start.Add(4 * time.Hour), start.Add(5 * time.Hour)}} {
		if len(read(window(bounds[0], bounds[1]), f.token, http.StatusOK)) != 0 {
			t.Fatal("half-open boundary incorrectly overlaps availability")
		}
	}
	read(window(start, start.Add(31*24*time.Hour)), f.token, http.StatusOK)
	read(window(start, start.Add(32*24*time.Hour)), f.token, http.StatusUnprocessableEntity)
	read(window(start, start), f.token, http.StatusUnprocessableEntity)
	for _, path := range []string{paths[0] + "&afterPlanId=00000000-0000-0000-0000-000000000000", paths[1] + "&afterId=00000000-0000-0000-0000-000000000000"} {
		read(path, f.token, http.StatusUnprocessableEntity)
	}
	if f.snapshot(t) != before {
		t.Fatal("range/cursor reads changed business/audit state")
	}
	if _, err := f.pool.Exec(t.Context(), `INSERT INTO resource_availability(therapist_id,starts_at,ends_at,created_by) VALUES($1,$2,$3,$4)`, f.assigned.id, start.Add(15*time.Minute), start.Add(30*time.Minute), f.actor); err != nil {
		t.Fatal(err)
	}
	if len(read(paths[1], f.token, http.StatusOK)) != 1 {
		t.Fatal("multiple windows duplicated a therapist account")
	}
	if _, err := f.pool.Exec(t.Context(), `UPDATE staff_accounts SET active=false WHERE id=$1`, f.actor); err != nil {
		t.Fatal(err)
	}
	for _, path := range paths {
		read(path, f.token, http.StatusUnauthorized)
	}
}
