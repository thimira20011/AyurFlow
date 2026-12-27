//go:build integration

package inventory_test

import (
	"errors"
	"sync"
	"testing"
	"time"

	"ayurflow/backend/internal/inventory"
	"ayurflow/backend/internal/scheduling"
	"ayurflow/backend/internal/testutil"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

func syntheticSession(t *testing.T, pool *pgxpool.Pool, reception, therapist string) (string, string) {
	t.Helper()
	var patient, plan, stage, room, session string
	if err := pool.QueryRow(t.Context(), `INSERT INTO patients(display_name,created_by,updated_by)
		VALUES ('Synthetic botanical patient',$1,$1) RETURNING id::text`, reception).Scan(&patient); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(t.Context(), `INSERT INTO care_plans(patient_id,created_by,updated_by)
		VALUES ($1,$2,$2) RETURNING id::text`, patient, reception).Scan(&plan); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(t.Context(), `INSERT INTO plan_stages(plan_id,ordinal,label)
		VALUES ($1,1,'Synthetic preparatory') RETURNING id::text`, plan).Scan(&stage); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE plan_stages SET status='approved',approved_by=$2,approved_at=clock_timestamp() WHERE id=$1`, stage, reception); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE care_plans SET status='active',current_stage_ordinal=1 WHERE id=$1`, plan); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(t.Context(), `INSERT INTO clinic_rooms(code,name,created_by)
		VALUES ('SYN-PREP-ROOM','Synthetic preparation room',$1) RETURNING id::text`, reception).Scan(&room); err != nil {
		t.Fatal(err)
	}
	start := time.Now().UTC().Add(time.Hour)
	if err := pool.QueryRow(t.Context(), `INSERT INTO therapy_sessions(patient_id,plan_id,stage_id,room_id,therapist_id,starts_at,ends_at,created_by,updated_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id::text`, patient, plan, stage, room, therapist, start, start.Add(time.Hour), reception).Scan(&session); err != nil {
		t.Fatal(err)
	}
	if _, err := scheduling.NewService(pool).Start(t.Context(), therapist, session); err != nil {
		t.Fatal(err)
	}
	return patient, session
}

func TestAT09To11PreparationAndConsumption(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool)
	dispensary := seedStaff(t, pool, "synthetic-preparation-dispensary", "dispensary")
	reception := seedStaff(t, pool, "synthetic-preparation-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-preparation-therapist", "therapist")
	patient, session := syntheticSession(t, pool, reception, therapist)
	itemA, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{Code: "PREP-ASHWA", DisplayName: "Synthetic Ashwagandha"})
	if err != nil {
		t.Fatal(err)
	}
	itemB, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{Code: "PREP-GUDU", DisplayName: "Synthetic Guduchi"})
	if err != nil {
		t.Fatal(err)
	}
	expiry := time.Now().UTC().AddDate(1, 0, 0).Format("2006-01-02")
	batchA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{ItemID: itemA.ID, BatchReference: "PREP-LOT-A", ReceivedGrams: "50.000", ExpiresAt: &expiry})
	if err != nil {
		t.Fatal(err)
	}
	batchB, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{ItemID: itemB.ID, BatchReference: "PREP-LOT-B", ReceivedGrams: "37.500", ExpiresAt: &expiry})
	if err != nil {
		t.Fatal(err)
	}
	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{Code: "PREP-RECIPE", DisplayName: "Synthetic two ingredient recipe", BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{{ItemID: itemA.ID, QuantityGrams: "20.000"}, {ItemID: itemB.ID, QuantityGrams: "15.000"}}})
	if err != nil {
		t.Fatal(err)
	}
	prep, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{PatientID: patient, SessionID: session, RecipeID: recipe.ID, TargetYieldGrams: "250.000"})
	if err != nil {
		t.Fatal(err)
	}
	if prep.Status != "prepared" || len(prep.Snapshot) != 2 {
		t.Fatalf("saved snapshot: %+v", prep)
	}
	var remaining string
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batchA.ID).Scan(&remaining); err != nil || remaining != "50.000" {
		t.Fatalf("save deducted stock: %s %v", remaining, err)
	}
	updated, err := svc.UpdateRecipe(t.Context(), dispensary, recipe.ID, inventory.RecipeRequest{Code: recipe.Code, DisplayName: "Synthetic changed recipe", BaseYieldGrams: "100.000", Version: recipe.Version,
		Ingredients: []inventory.RecipeIngredientInput{{ItemID: itemA.ID, QuantityGrams: "25.000"}}})
	if err != nil || updated.Version != 2 {
		t.Fatalf("update recipe: %+v %v", updated, err)
	}
	still, err := svc.GetPreparation(t.Context(), dispensary, prep.ID)
	if err != nil || len(still.Snapshot) != 2 {
		t.Fatalf("snapshot changed after recipe edit: %+v %v", still, err)
	}
	op := "7c4a1b9e-2001-4c9a-8a11-111111111111"
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, inventory.ConfirmConsumptionRequest{
		OperationID: "7c4a1b9e-2001-4c9a-8a11-111111111119",
		Allocations: []inventory.Allocation{{BatchID: batchA.ID, QuantityGrams: "50.000"}},
	}); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("partial allocation accepted: %v", err)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batchA.ID).Scan(&remaining); err != nil || remaining != "50.000" {
		t.Fatalf("partial allocation deducted stock: %s %v", remaining, err)
	}
	request := inventory.ConfirmConsumptionRequest{OperationID: op, Allocations: []inventory.Allocation{{BatchID: batchA.ID, QuantityGrams: "50.000"}, {BatchID: batchB.ID, QuantityGrams: "37.500"}}}
	confirmed, replay, err := svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, request)
	if err != nil || replay || confirmed.Status != "consumed" || len(confirmed.Consumptions) != 2 {
		t.Fatalf("confirm: %+v %v replay=%v", confirmed, err, replay)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batchA.ID).Scan(&remaining); err != nil || remaining != "0.000" {
		t.Fatalf("stock after confirm: %s %v", remaining, err)
	}
	_, replay, err = svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, request)
	if err != nil || !replay {
		t.Fatalf("same-payload retry: %v replay=%v", err, replay)
	}
	request.Allocations[0].QuantityGrams = "49.000"
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, request); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("changed operation payload: %v", err)
	}
	forward, err := svc.TraceBatch(t.Context(), dispensary, batchA.ID)
	if err != nil || len(forward) != 1 || forward[0].PatientID != patient {
		t.Fatalf("forward trace: %+v %v", forward, err)
	}
	reverse, err := svc.TracePatient(t.Context(), dispensary, patient)
	if err != nil || len(reverse) != 2 {
		t.Fatalf("reverse trace: %+v %v", reverse, err)
	}
	if _, err := svc.TracePatient(t.Context(), reception, patient); !errors.Is(err, inventory.ErrForbidden) {
		t.Fatalf("reception trace: %v", err)
	}
}

func TestConcurrentConsumptionCannotOverdrawBatch(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool)
	dispensary := seedStaff(t, pool, "synthetic-race-dispensary", "dispensary")
	reception := seedStaff(t, pool, "synthetic-race-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-race-therapist", "therapist")
	patient, session := syntheticSession(t, pool, reception, therapist)
	item, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{Code: "PREP-RACE", DisplayName: "Synthetic race item"})
	if err != nil {
		t.Fatal(err)
	}
	expiry := time.Now().UTC().AddDate(1, 0, 0).Format("2006-01-02")
	batch, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{ItemID: item.ID, BatchReference: "PREP-RACE-LOT", ReceivedGrams: "10.000", ExpiresAt: &expiry})
	if err != nil {
		t.Fatal(err)
	}
	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{Code: "PREP-RACE-REC", DisplayName: "Synthetic race recipe", BaseYieldGrams: "10.000",
		Ingredients: []inventory.RecipeIngredientInput{{ItemID: item.ID, QuantityGrams: "10.000"}}})
	if err != nil {
		t.Fatal(err)
	}
	var preparations []inventory.Preparation
	for i := 0; i < 2; i++ {
		prep, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{PatientID: patient, SessionID: session, RecipeID: recipe.ID, TargetYieldGrams: "10.000"})
		if err != nil {
			t.Fatal(err)
		}
		preparations = append(preparations, prep)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for i, prep := range preparations {
		wg.Add(1)
		go func(i int, id string) {
			defer wg.Done()
			_, _, err := svc.ConfirmConsumption(t.Context(), dispensary, id,
				inventory.ConfirmConsumptionRequest{OperationID: []string{"7c4a1b9e-2001-4c9a-8a11-111111111112", "7c4a1b9e-2001-4c9a-8a11-111111111113"}[i], Allocations: []inventory.Allocation{{BatchID: batch.ID, QuantityGrams: "10.000"}}})
			results <- err
		}(i, prep.ID)
	}
	wg.Wait()
	close(results)
	success, conflicts := 0, 0
	for err := range results {
		if err == nil {
			success++
		} else if errors.Is(err, inventory.ErrConflict) {
			conflicts++
		} else {
			t.Fatalf("race: %v", err)
		}
	}
	if success != 1 || conflicts != 1 {
		t.Fatalf("stock race: success=%d conflicts=%d", success, conflicts)
	}
}

func TestTaskINV02FlatRecipesAndScaling(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool)

	dispensary := seedStaff(t, pool, "synthetic-inv02-dispensary", "dispensary")
	clinician := seedStaff(t, pool, "synthetic-inv02-clinician", "clinician")
	reportReader := seedStaff(t, pool, "synthetic-inv02-reader", "report_reader")
	reception := seedStaff(t, pool, "synthetic-inv02-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-inv02-therapist", "therapist")
	admin := seedStaff(t, pool, "synthetic-inv02-admin", "administrator")

	patient, session := syntheticSession(t, pool, reception, therapist)

	itemAshwa, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV02-ASHWA",
		DisplayName: "Synthetic Ashwagandha Root",
	})
	if err != nil {
		t.Fatalf("create Ashwagandha: %v", err)
	}
	itemGudu, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV02-GUDU",
		DisplayName: "Synthetic Guduchi Stem",
	})
	if err != nil {
		t.Fatalf("create Guduchi: %v", err)
	}
	itemBala, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV02-BALA",
		DisplayName: "Synthetic Bala Root",
	})
	if err != nil {
		t.Fatalf("create Bala: %v", err)
	}
	itemInactive, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV02-INACTIVE",
		DisplayName: "Synthetic Deactivated Herb",
	})
	if err != nil {
		t.Fatalf("create inactive item: %v", err)
	}
	if _, err := svc.DeactivateItem(t.Context(), dispensary, itemInactive.ID, inventory.DeactivateItemRequest{
		Reason: "Discontinued synthetic herb",
	}); err != nil {
		t.Fatalf("deactivate item: %v", err)
	}

	// Non-dispensary roles cannot create recipes (including administrator alone).
	for _, actor := range []string{clinician, reportReader, reception, admin} {
		if _, err := svc.CreateRecipe(t.Context(), actor, inventory.RecipeRequest{
			Code:           "INV02-FORBID",
			DisplayName:    "Unauthorized recipe",
			BaseYieldGrams: "100.000",
			Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemAshwa.ID, QuantityGrams: "20.000"}},
		}); !errors.Is(err, inventory.ErrForbidden) {
			t.Fatalf("actor %s create recipe err = %v, want ErrForbidden", actor, err)
		}
	}

	// Reject duplicate ingredients, zero grams, unknown item, and deactivated botanical item.
	if _, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-DUP",
		DisplayName:    "Duplicate ingredient recipe",
		BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: itemAshwa.ID, QuantityGrams: "10.000"},
			{ItemID: itemAshwa.ID, QuantityGrams: "5.000"},
		},
	}); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("duplicate ingredients err = %v, want ErrValidation", err)
	}
	if _, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-ZERO",
		DisplayName:    "Zero grams recipe",
		BaseYieldGrams: "100.000",
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemAshwa.ID, QuantityGrams: "0.000"}},
	}); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("zero grams err = %v, want ErrValidation", err)
	}
	if _, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-MISSING",
		DisplayName:    "Missing item recipe",
		BaseYieldGrams: "100.000",
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: "99999999-9999-4999-8999-999999999999", QuantityGrams: "10.000"}},
	}); !errors.Is(err, inventory.ErrNotFound) {
		t.Fatalf("missing item err = %v, want ErrNotFound", err)
	}
	if _, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-DEACT",
		DisplayName:    "Deactivated item recipe",
		BaseYieldGrams: "100.000",
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemInactive.ID, QuantityGrams: "10.000"}},
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("deactivated item err = %v, want ErrConflict", err)
	}

	// D-PRE-01 (AT09): Create flat recipe with 20.000g Ashwagandha + 15.000g Guduchi per 100.000g.
	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-ASHWA-GUDU",
		DisplayName:    "Synthetic Ashwagandha-Guduchi Decoction Mix",
		BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: itemAshwa.ID, QuantityGrams: "20.000"},
			{ItemID: itemGudu.ID, QuantityGrams: "15.000"},
		},
	})
	if err != nil {
		t.Fatalf("create recipe: %v", err)
	}
	if recipe.Version != 1 || len(recipe.Ingredients) != 2 {
		t.Fatalf("unexpected created recipe: %+v", recipe)
	}

	// Read permissions: dispensary, clinician, report_reader allowed; receptionist and admin forbidden.
	for _, actor := range []string{dispensary, clinician, reportReader} {
		if _, err := svc.GetRecipe(t.Context(), actor, recipe.ID); err != nil {
			t.Fatalf("actor %s GetRecipe err = %v", actor, err)
		}
		if _, err := svc.ListRecipes(t.Context(), actor); err != nil {
			t.Fatalf("actor %s ListRecipes err = %v", actor, err)
		}
	}
	for _, actor := range []string{reception, admin} {
		if _, err := svc.GetRecipe(t.Context(), actor, recipe.ID); !errors.Is(err, inventory.ErrForbidden) {
			t.Fatalf("actor %s GetRecipe err = %v, want ErrForbidden", actor, err)
		}
	}

	// Verify D-PRE-01 scaling: 250.000g target -> 50.000g Ashwagandha, 37.500g Guduchi.
	prep1, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "250.000",
	})
	if err != nil {
		t.Fatalf("save D-PRE-01 preparation: %v", err)
	}
	if prep1.RecipeVersion != 1 || len(prep1.Snapshot) != 2 {
		t.Fatalf("unexpected D-PRE-01 snapshot: %+v", prep1)
	}
	if prep1.Snapshot[0].ItemCode != "INV02-ASHWA" || prep1.Snapshot[0].RequiredGrams != "50.000" {
		t.Fatalf("Ashwagandha scaled = %+v, want 50.000", prep1.Snapshot[0])
	}
	if prep1.Snapshot[1].ItemCode != "INV02-GUDU" || prep1.Snapshot[1].RequiredGrams != "37.500" {
		t.Fatalf("Guduchi scaled = %+v, want 37.500", prep1.Snapshot[1])
	}

	// D-PRE-02 (DEC03 rounding): 10.000g Bala per 300.000g scaled to 100.000g -> 3.333g.
	roundRecipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV02-ROUND",
		DisplayName:    "Synthetic Three-Part Bala Blend",
		BaseYieldGrams: "300.000",
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemBala.ID, QuantityGrams: "10.000"}},
	})
	if err != nil {
		t.Fatalf("create rounding recipe: %v", err)
	}
	prepRound, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         roundRecipe.ID,
		TargetYieldGrams: "100.000",
	})
	if err != nil {
		t.Fatalf("save D-PRE-02 preparation: %v", err)
	}
	if len(prepRound.Snapshot) != 1 || prepRound.Snapshot[0].RequiredGrams != "3.333" {
		t.Fatalf("D-PRE-02 snapshot = %+v, want 3.333", prepRound.Snapshot)
	}

	// Optimistic version check on update and audit verification.
	if _, err := svc.UpdateRecipe(t.Context(), dispensary, recipe.ID, inventory.RecipeRequest{
		Code:           recipe.Code,
		DisplayName:    "Stale update",
		BaseYieldGrams: "100.000",
		Version:        99,
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemAshwa.ID, QuantityGrams: "25.000"}},
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("stale version update err = %v, want ErrConflict", err)
	}

	updated, err := svc.UpdateRecipe(t.Context(), dispensary, recipe.ID, inventory.RecipeRequest{
		Code:           recipe.Code,
		DisplayName:    "Updated Ashwagandha Mix",
		BaseYieldGrams: "100.000",
		Version:        1,
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemAshwa.ID, QuantityGrams: "25.000"}},
	})
	if err != nil || updated.Version != 2 || len(updated.Ingredients) != 1 {
		t.Fatalf("update recipe = %+v, err = %v", updated, err)
	}

	// Saved preparation snapshot remains unchanged after recipe update (PRE-02).
	unchanged, err := svc.GetPreparation(t.Context(), dispensary, prep1.ID)
	if err != nil {
		t.Fatalf("get unchanged preparation: %v", err)
	}
	if unchanged.RecipeVersion != 1 || len(unchanged.Snapshot) != 2 || unchanged.Snapshot[0].RequiredGrams != "50.000" || unchanged.Snapshot[1].RequiredGrams != "37.500" {
		t.Fatalf("snapshot altered after recipe edit: %+v", unchanged)
	}

	// Verify transactional audit events for recipe.created and recipe.updated.
	var createdCount, updatedCount int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='recipe' AND object_id=$1 AND action='recipe.created'`, recipe.ID).Scan(&createdCount); err != nil {
		t.Fatalf("query recipe.created audit: %v", err)
	}
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='recipe' AND object_id=$1 AND action='recipe.updated'`, recipe.ID).Scan(&updatedCount); err != nil {
		t.Fatalf("query recipe.updated audit: %v", err)
	}
	if createdCount != 1 || updatedCount != 1 {
		t.Fatalf("audit counts created=%d updated=%d, want 1 and 1", createdCount, updatedCount)
	}
}

func TestTaskINV03ImmutablePreparationSnapshots(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool)

	dispensary := seedStaff(t, pool, "synthetic-inv03-dispensary", "dispensary")
	reception := seedStaff(t, pool, "synthetic-inv03-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-inv03-therapist", "therapist")
	clinician := seedStaff(t, pool, "synthetic-inv03-clinician", "clinician")
	reader := seedStaff(t, pool, "synthetic-inv03-reader", "report_reader")
	admin := seedStaff(t, pool, "synthetic-inv03-admin", "administrator")

	patient, session := syntheticSession(t, pool, reception, therapist)

	// Create a second patient to verify cross-patient session mismatch rejection.
	var otherPatient string
	if err := pool.QueryRow(t.Context(), `INSERT INTO patients(display_name,created_by,updated_by)
		VALUES ('Synthetic second patient',$1,$1) RETURNING id::text`, reception).Scan(&otherPatient); err != nil {
		t.Fatalf("insert second patient: %v", err)
	}

	itemA, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV03-ASHWA",
		DisplayName: "Synthetic Ashwagandha Root",
	})
	if err != nil {
		t.Fatalf("create itemA: %v", err)
	}
	itemB, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV03-GUDU",
		DisplayName: "Synthetic Guduchi Stem",
	})
	if err != nil {
		t.Fatalf("create itemB: %v", err)
	}

	expiry := time.Now().UTC().AddDate(1, 0, 0).Format("2006-01-02")
	batchA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID:         itemA.ID,
		BatchReference: "INV03-LOT-A",
		ReceivedGrams:  "100.000",
		ExpiresAt:      &expiry,
	})
	if err != nil {
		t.Fatalf("receive batchA: %v", err)
	}

	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV03-RECIPE",
		DisplayName:    "Synthetic Decoction Mix",
		BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: itemA.ID, QuantityGrams: "20.000"},
			{ItemID: itemB.ID, QuantityGrams: "15.000"},
		},
	})
	if err != nil {
		t.Fatalf("create recipe: %v", err)
	}

	// Non-dispensary roles cannot save, list, or read preparations.
	for _, actor := range []string{reception, therapist, clinician, reader, admin} {
		if _, err := svc.SavePreparation(t.Context(), actor, inventory.SavePreparationRequest{
			PatientID:        patient,
			SessionID:        session,
			RecipeID:         recipe.ID,
			TargetYieldGrams: "250.000",
		}); !errors.Is(err, inventory.ErrForbidden) {
			t.Fatalf("actor %s SavePreparation err = %v, want ErrForbidden", actor, err)
		}
	}

	// Cross-patient session mismatch must be rejected with ErrNotFound.
	if _, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        otherPatient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "250.000",
	}); !errors.Is(err, inventory.ErrNotFound) {
		t.Fatalf("cross-patient session err = %v, want ErrNotFound", err)
	}

	// Save two immutable snapshots against the same session (PRE-02, PRE-03, AT09).
	prep1, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "250.000",
	})
	if err != nil {
		t.Fatalf("save prep1: %v", err)
	}
	if prep1.Status != "prepared" || prep1.RecipeVersion != 1 || prep1.ConsumedBy != nil || prep1.ConsumedAt != nil || prep1.OperationID != nil {
		t.Fatalf("unexpected prep1 header: %+v", prep1)
	}
	if len(prep1.Snapshot) != 2 || len(prep1.Consumptions) != 0 {
		t.Fatalf("unexpected prep1 items/consumptions: %+v", prep1)
	}

	prep2, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "500.000",
	})
	if err != nil {
		t.Fatalf("save prep2: %v", err)
	}
	if len(prep2.Snapshot) != 2 || prep2.Snapshot[0].RequiredGrams != "100.000" || prep2.Snapshot[1].RequiredGrams != "75.000" {
		t.Fatalf("unexpected prep2 scaling: %+v", prep2.Snapshot)
	}

	// PRE-03: Saving preparations never reserves or deducts stock or creates traceability rows.
	var remaining string
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batchA.ID).Scan(&remaining); err != nil || remaining != "100.000" {
		t.Fatalf("stock changed after saving preparations: remaining=%q err=%v", remaining, err)
	}
	var consumptionRows int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM batch_consumptions WHERE preparation_id IN ($1,$2)`, prep1.ID, prep2.ID).Scan(&consumptionRows); err != nil || consumptionRows != 0 {
		t.Fatalf("unexpected consumption rows after save: %d err=%v", consumptionRows, err)
	}
	if trace, err := svc.TraceBatch(t.Context(), dispensary, batchA.ID); err != nil || len(trace) != 0 {
		t.Fatalf("unconsumed preparation leaked into batch trace: %+v err=%v", trace, err)
	}
	if trace, err := svc.TracePatient(t.Context(), dispensary, patient); err != nil || len(trace) != 0 {
		t.Fatalf("unconsumed preparation leaked into patient trace: %+v err=%v", trace, err)
	}

	// Verify preparation.created audit event exists.
	var prepAuditCount int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='preparation' AND object_id=$1 AND action='preparation.created' AND actor_id=$2`, prep1.ID, dispensary).Scan(&prepAuditCount); err != nil || prepAuditCount != 1 {
		t.Fatalf("preparation.created audit count = %d err=%v, want 1", prepAuditCount, err)
	}

	// Filtered listing by patientId, sessionId, and status.
	preparedList, err := svc.ListPreparationsFiltered(t.Context(), dispensary, inventory.ListPreparationsFilter{
		PatientID: patient,
		SessionID: session,
		Status:    "prepared",
	})
	if err != nil || len(preparedList) != 2 {
		t.Fatalf("ListPreparationsFiltered(prepared) = %d err=%v, want 2", len(preparedList), err)
	}
	consumedList, err := svc.ListPreparationsFiltered(t.Context(), dispensary, inventory.ListPreparationsFilter{
		PatientID: patient,
		SessionID: session,
		Status:    "consumed",
	})
	if err != nil || len(consumedList) != 0 {
		t.Fatalf("ListPreparationsFiltered(consumed) = %d err=%v, want 0", len(consumedList), err)
	}
	if _, err := svc.ListPreparationsFiltered(t.Context(), dispensary, inventory.ListPreparationsFilter{
		PatientID: patient,
		Status:    "invalid",
	}); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("invalid status filter err = %v, want ErrValidation", err)
	}

	// Update recipe AND deactivate itemB; prep1 snapshot must retain original v1 quantities and metadata.
	if _, err := svc.UpdateRecipe(t.Context(), dispensary, recipe.ID, inventory.RecipeRequest{
		Code:           recipe.Code,
		DisplayName:    "Revised Single-Herb Mix",
		BaseYieldGrams: "200.000",
		Version:        1,
		Ingredients:    []inventory.RecipeIngredientInput{{ItemID: itemA.ID, QuantityGrams: "90.000"}},
	}); err != nil {
		t.Fatalf("update recipe: %v", err)
	}
	if _, err := svc.DeactivateItem(t.Context(), dispensary, itemB.ID, inventory.DeactivateItemRequest{
		Reason: "Discontinued after preparation snapshot",
	}); err != nil {
		t.Fatalf("deactivate itemB: %v", err)
	}
	reloaded, err := svc.GetPreparation(t.Context(), dispensary, prep1.ID)
	if err != nil {
		t.Fatalf("reload prep1: %v", err)
	}
	if reloaded.RecipeVersion != 1 || reloaded.TargetYieldGrams != "250.000" || len(reloaded.Snapshot) != 2 ||
		reloaded.Snapshot[0].ItemCode != "INV03-ASHWA" || reloaded.Snapshot[0].BaseQuantityGrams != "20.000" || reloaded.Snapshot[0].RequiredGrams != "50.000" ||
		reloaded.Snapshot[1].ItemCode != "INV03-GUDU" || reloaded.Snapshot[1].BaseQuantityGrams != "15.000" || reloaded.Snapshot[1].RequiredGrams != "37.500" {
		t.Fatalf("prep1 snapshot mutated after recipe update & item deactivation: %+v", reloaded)
	}

	// Database-level append-only trigger checks (protect_preparation_history).
	for _, tc := range []struct {
		name string
		sql  string
		arg  string
	}{
		{"update snapshot item", `UPDATE preparation_snapshot_items SET required_grams=1.000 WHERE preparation_id=$1`, prep1.ID},
		{"delete snapshot item", `DELETE FROM preparation_snapshot_items WHERE preparation_id=$1`, prep1.ID},
		{"delete preparation", `DELETE FROM preparations WHERE id=$1`, prep1.ID},
		{"mutate preparation target yield", `UPDATE preparations SET target_yield_grams=1.000 WHERE id=$1`, prep1.ID},
	} {
		_, err := pool.Exec(t.Context(), tc.sql, tc.arg)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "P0001" {
			t.Fatalf("%s expected trigger error P0001, got %v", tc.name, err)
		}
	}

	// Care plan on hold and cancelled session must reject new preparation snapshots with ErrConflict.
	if _, err := pool.Exec(t.Context(), `UPDATE care_plans SET status='held' WHERE patient_id=$1`, patient); err != nil {
		t.Fatalf("put plan on hold: %v", err)
	}
	if _, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "100.000",
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("on-hold plan SavePreparation err = %v, want ErrConflict", err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE care_plans SET status='active' WHERE patient_id=$1`, patient); err != nil {
		t.Fatalf("restore plan active: %v", err)
	}
	// Started (in_progress) sessions cannot revert to cancelled; create and cancel a separate booked session.
	var cancelledSession string
	if err := pool.QueryRow(t.Context(), `INSERT INTO therapy_sessions(patient_id,plan_id,stage_id,room_id,therapist_id,starts_at,ends_at,created_by,updated_by)
		SELECT patient_id,plan_id,stage_id,room_id,therapist_id,starts_at + interval '3 hours',ends_at + interval '3 hours',created_by,updated_by
		FROM therapy_sessions WHERE id=$1 RETURNING id::text`, session).Scan(&cancelledSession); err != nil {
		t.Fatalf("insert booked session to cancel: %v", err)
	}
	if _, err := scheduling.NewService(pool).Cancel(t.Context(), reception, cancelledSession, "Synthetic cancelled session"); err != nil {
		t.Fatalf("cancel booked session: %v", err)
	}
	if _, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        cancelledSession,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "100.000",
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("cancelled session SavePreparation err = %v, want ErrConflict", err)
	}
}

func TestTaskINV04ManualAllocationAndAtomicConsumption(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool).WithClock(func() time.Time {
		return time.Date(2026, 10, 31, 8, 0, 0, 0, time.UTC)
	})

	dispensary := seedStaff(t, pool, "synthetic-inv04-dispensary", "dispensary")
	reception := seedStaff(t, pool, "synthetic-inv04-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-inv04-therapist", "therapist")
	clinician := seedStaff(t, pool, "synthetic-inv04-clinician", "clinician")
	admin := seedStaff(t, pool, "synthetic-inv04-admin", "administrator")

	patient, session := syntheticSession(t, pool, reception, therapist)

	itemAshwa, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV04-ASHWA",
		DisplayName: "Synthetic Ashwagandha Root",
	})
	if err != nil {
		t.Fatalf("create Ashwagandha: %v", err)
	}
	itemGudu, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV04-GUDU",
		DisplayName: "Synthetic Guduchi Stem",
	})
	if err != nil {
		t.Fatalf("create Guduchi: %v", err)
	}
	itemBala, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code:        "INV04-BALA",
		DisplayName: "Synthetic Bala Root",
	})
	if err != nil {
		t.Fatalf("create Bala: %v", err)
	}

	futureExp := "2027-06-30"
	expiredExp := "2026-10-30"
	batchAshwaA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV04-ASHWA-A", ReceivedGrams: "1000.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchAshwaA: %v", err)
	}
	batchAshwaB, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV04-ASHWA-B", ReceivedGrams: "500.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchAshwaB: %v", err)
	}
	batchGuduA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV04-GUDU-A", ReceivedGrams: "400.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchGuduA: %v", err)
	}
	batchGuduSmall, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV04-GUDU-SMALL", ReceivedGrams: "10.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchGuduSmall: %v", err)
	}
	batchGuduBlocked, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV04-GUDU-BLK", ReceivedGrams: "100.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchGuduBlocked: %v", err)
	}
	if _, err := svc.BlockBatch(t.Context(), dispensary, batchGuduBlocked.ID, inventory.BlockBatchRequest{
		Reason: "Packaging seal damaged during transit",
	}); err != nil {
		t.Fatalf("block batchGuduBlocked: %v", err)
	}
	batchGuduExpired, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV04-GUDU-EXP", ReceivedGrams: "100.000", ExpiresAt: &expiredExp,
	})
	if err != nil {
		t.Fatalf("receive batchGuduExpired: %v", err)
	}
	batchGuduUnknown, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV04-GUDU-UNK", ReceivedGrams: "100.000", ExpiresAt: nil,
	})
	if err != nil {
		t.Fatalf("receive batchGuduUnknown: %v", err)
	}
	batchBalaWrongItem, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemBala.ID, BatchReference: "INV04-BALA-WRONG", ReceivedGrams: "100.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatalf("receive batchBalaWrongItem: %v", err)
	}

	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code:           "INV04-RECIPE",
		DisplayName:    "Synthetic Ashwagandha-Guduchi Decoction Mix",
		BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: itemAshwa.ID, QuantityGrams: "20.000"},
			{ItemID: itemGudu.ID, QuantityGrams: "15.000"},
		},
	})
	if err != nil {
		t.Fatalf("create recipe: %v", err)
	}
	prep, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID:        patient,
		SessionID:        session,
		RecipeID:         recipe.ID,
		TargetYieldGrams: "250.000",
	})
	if err != nil {
		t.Fatalf("save prep: %v", err)
	}

	// Non-dispensary roles cannot confirm consumption.
	for _, actor := range []string{reception, clinician, admin} {
		if _, _, err := svc.ConfirmConsumption(t.Context(), actor, prep.ID, inventory.ConfirmConsumptionRequest{
			OperationID: "7c4a1b9e-2004-4c9a-8a11-000000000001",
			Allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
			},
		}); !errors.Is(err, inventory.ErrForbidden) {
			t.Fatalf("actor %s ConfirmConsumption err = %v, want ErrForbidden", actor, err)
		}
	}

	// D-CON-03 (a–f): Batch A is valid & sufficient, Batch B fails; entire transaction rolls back cleanly.
	assertBatchAUnchanged := func(label string) {
		t.Helper()
		var rem, status string
		var cnt int
		if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batchAshwaA.ID).Scan(&rem); err != nil || rem != "1000.000" {
			t.Fatalf("%s: batchAshwaA remaining = %q err=%v, want 1000.000", label, rem, err)
		}
		if err := pool.QueryRow(t.Context(), `SELECT status FROM preparations WHERE id=$1`, prep.ID).Scan(&status); err != nil || status != "prepared" {
			t.Fatalf("%s: preparation status = %q err=%v, want prepared", label, status, err)
		}
		if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM batch_consumptions WHERE preparation_id=$1`, prep.ID).Scan(&cnt); err != nil || cnt != 0 {
			t.Fatalf("%s: batch_consumptions count = %d err=%v, want 0", label, cnt, err)
		}
	}

	for _, tc := range []struct {
		name        string
		opID        string
		allocations []inventory.Allocation
		wantErr     error
	}{
		{
			name: "D-CON-03a insufficient second batch",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000011",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchGuduSmall.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrConflict,
		},
		{
			name: "D-CON-03b blocked second batch",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000012",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchGuduBlocked.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrConflict,
		},
		{
			name: "D-CON-03c expired second batch",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000013",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchGuduExpired.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrConflict,
		},
		{
			name: "D-CON-03c unknown expiry second batch",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000014",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchGuduUnknown.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrConflict,
		},
		{
			name: "D-CON-03d wrong botanical item batch",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000015",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
				{BatchID: batchBalaWrongItem.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrValidation,
		},
		{
			name: "D-CON-03e under-allocated total",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000016",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "49.000"},
				{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrValidation,
		},
		{
			name: "D-CON-03e over-allocated total",
			opID: "7c4a1b9e-2004-4c9a-8a11-000000000017",
			allocations: []inventory.Allocation{
				{BatchID: batchAshwaA.ID, QuantityGrams: "51.000"},
				{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
			},
			wantErr: inventory.ErrValidation,
		},
	} {
		if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, inventory.ConfirmConsumptionRequest{
			OperationID: tc.opID,
			Allocations: tc.allocations,
		}); !errors.Is(err, tc.wantErr) {
			t.Fatalf("%s err = %v, want %v", tc.name, err, tc.wantErr)
		}
		assertBatchAUnchanged(tc.name)
	}

	// D-CON-01: Manual split allocation across 3 batches commits atomically.
	opConfirm := "7c4a1b9e-2004-4c9a-8a11-111111111111"
	confirmed, replay, err := svc.ConfirmConsumption(t.Context(), dispensary, prep.ID, inventory.ConfirmConsumptionRequest{
		OperationID: opConfirm,
		Allocations: []inventory.Allocation{
			{BatchID: batchAshwaA.ID, QuantityGrams: "30.000"},
			{BatchID: batchAshwaB.ID, QuantityGrams: "20.000"},
			{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
		},
	})
	if err != nil || replay || confirmed.Status != "consumed" || len(confirmed.Consumptions) != 3 {
		t.Fatalf("D-CON-01 confirm = %+v replay=%v err=%v", confirmed, replay, err)
	}
	for id, want := range map[string]string{
		batchAshwaA.ID: "970.000",
		batchAshwaB.ID: "480.000",
		batchGuduA.ID:  "362.500",
	} {
		var rem string
		if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, id).Scan(&rem); err != nil || rem != want {
			t.Fatalf("batch %s remaining = %q err=%v, want %s", id, rem, err, want)
		}
	}
	var auditCount int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='preparation' AND object_id=$1 AND action='preparation.consumed'`, prep.ID).Scan(&auditCount); err != nil || auditCount != 1 {
		t.Fatalf("preparation.consumed audit count = %d err=%v, want 1", auditCount, err)
	}

	// D-CON-06: Referenced batch deletion and consumed history mutation are blocked by PostgreSQL.
	for _, tc := range []struct {
		name string
		sql  string
		arg  string
	}{
		{"delete consumed batch", `DELETE FROM stock_batches WHERE id=$1`, batchAshwaA.ID},
		{"mutate batch_consumptions", `UPDATE batch_consumptions SET quantity_grams=1.000 WHERE preparation_id=$1`, prep.ID},
		{"delete batch_consumptions", `DELETE FROM batch_consumptions WHERE preparation_id=$1`, prep.ID},
		{"mutate consumed preparation status", `UPDATE preparations SET status='prepared', consumed_by=NULL, consumed_at=NULL, operation_id=NULL WHERE id=$1`, prep.ID},
	} {
		if _, err := pool.Exec(t.Context(), tc.sql, tc.arg); err == nil {
			t.Fatalf("%s unexpectedly succeeded", tc.name)
		}
	}

	// D-CON-05: Reverse-order multi-batch concurrent confirmation cannot deadlock or overdraw.
	raceItem1, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code: "INV04-RACE-1", DisplayName: "Synthetic race herb 1",
	})
	if err != nil {
		t.Fatal(err)
	}
	raceItem2, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code: "INV04-RACE-2", DisplayName: "Synthetic race herb 2",
	})
	if err != nil {
		t.Fatal(err)
	}
	raceBatchX, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: raceItem1.ID, BatchReference: "INV04-RACE-X", ReceivedGrams: "40.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}
	raceBatchY, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: raceItem2.ID, BatchReference: "INV04-RACE-Y", ReceivedGrams: "100.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}
	raceRecipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code: "INV04-RACE-REC", DisplayName: "Synthetic two-batch race recipe", BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: raceItem1.ID, QuantityGrams: "30.000"},
			{ItemID: raceItem2.ID, QuantityGrams: "20.000"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	racePrep1, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID: patient, SessionID: session, RecipeID: raceRecipe.ID, TargetYieldGrams: "100.000",
	})
	if err != nil {
		t.Fatal(err)
	}
	racePrep2, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID: patient, SessionID: session, RecipeID: raceRecipe.ID, TargetYieldGrams: "100.000",
	})
	if err != nil {
		t.Fatal(err)
	}

	var wg sync.WaitGroup
	raceErrs := make(chan error, 2)
	wg.Add(2)
	go func() {
		defer wg.Done()
		_, _, err := svc.ConfirmConsumption(t.Context(), dispensary, racePrep1.ID, inventory.ConfirmConsumptionRequest{
			OperationID: "7c4a1b9e-2004-4c9a-8a11-222222222221",
			Allocations: []inventory.Allocation{
				{BatchID: raceBatchX.ID, QuantityGrams: "30.000"},
				{BatchID: raceBatchY.ID, QuantityGrams: "20.000"},
			},
		})
		raceErrs <- err
	}()
	go func() {
		defer wg.Done()
		_, _, err := svc.ConfirmConsumption(t.Context(), dispensary, racePrep2.ID, inventory.ConfirmConsumptionRequest{
			OperationID: "7c4a1b9e-2004-4c9a-8a11-222222222222",
			Allocations: []inventory.Allocation{
				{BatchID: raceBatchY.ID, QuantityGrams: "20.000"},
				{BatchID: raceBatchX.ID, QuantityGrams: "30.000"},
			},
		})
		raceErrs <- err
	}()
	wg.Wait()
	close(raceErrs)
	raceOK, raceConflict := 0, 0
	for err := range raceErrs {
		if err == nil {
			raceOK++
		} else if errors.Is(err, inventory.ErrConflict) {
			raceConflict++
		} else {
			t.Fatalf("unexpected reverse-order race error: %v", err)
		}
	}
	if raceOK != 1 || raceConflict != 1 {
		t.Fatalf("D-CON-05 race results: ok=%d conflict=%d, want 1 and 1", raceOK, raceConflict)
	}
	var remX, remY string
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, raceBatchX.ID).Scan(&remX); err != nil || remX != "10.000" {
		t.Fatalf("D-CON-05 batchX remaining = %q err=%v, want 10.000", remX, err)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, raceBatchY.ID).Scan(&remY); err != nil || remY != "80.000" {
		t.Fatalf("D-CON-05 batchY remaining = %q err=%v, want 80.000", remY, err)
	}
}

func TestTaskINV05UniqueConfirmationAndSafeRetries(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool).WithClock(func() time.Time {
		return time.Date(2026, 10, 31, 8, 0, 0, 0, time.UTC)
	})

	dispensary := seedStaff(t, pool, "synthetic-inv05-dispensary", "dispensary")
	reception := seedStaff(t, pool, "synthetic-inv05-reception", "receptionist")
	therapist := seedStaff(t, pool, "synthetic-inv05-therapist", "therapist")
	patient, session := syntheticSession(t, pool, reception, therapist)

	itemA, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code: "INV05-ASHWA", DisplayName: "Synthetic Ashwagandha Retry Herb",
	})
	if err != nil {
		t.Fatalf("create itemA: %v", err)
	}
	expiry := "2027-06-30"
	batch1, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemA.ID, BatchReference: "INV05-LOT-1", ReceivedGrams: "500.000", ExpiresAt: &expiry,
	})
	if err != nil {
		t.Fatalf("receive batch1: %v", err)
	}
	batch2, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemA.ID, BatchReference: "INV05-LOT-2", ReceivedGrams: "500.000", ExpiresAt: &expiry,
	})
	if err != nil {
		t.Fatalf("receive batch2: %v", err)
	}
	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code: "INV05-REC", DisplayName: "Synthetic Retry Recipe", BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{{ItemID: itemA.ID, QuantityGrams: "50.000"}},
	})
	if err != nil {
		t.Fatalf("create recipe: %v", err)
	}

	savePrep := func() inventory.Preparation {
		t.Helper()
		p, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
			PatientID: patient, SessionID: session, RecipeID: recipe.ID, TargetYieldGrams: "100.000",
		})
		if err != nil {
			t.Fatalf("save prep: %v", err)
		}
		return p
	}

	prep1 := savePrep()
	prep2 := savePrep()
	prepSameOpRace := savePrep()
	prepDistinctOpRace := savePrep()

	// 1. A failed confirmation rolls back cleanly and never burns the operationId.
	op1 := "7c4a1b9e-2005-4c9a-8a11-111111111111"
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, inventory.ConfirmConsumptionRequest{
		OperationID: op1,
		Allocations: []inventory.Allocation{{BatchID: batch1.ID, QuantityGrams: "10.000"}},
	}); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("initial under-allocated attempt err = %v, want ErrValidation", err)
	}
	var opRows int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM consumption_operations WHERE operation_id=$1`, op1).Scan(&opRows); err != nil || opRows != 0 {
		t.Fatalf("failed confirmation left consumption_operations rows = %d err=%v, want 0", opRows, err)
	}

	// 2. D-CON-02: Initial confirmation succeeds; identical & canonically equivalent retries return replay=true with zero extra deduction.
	req1 := inventory.ConfirmConsumptionRequest{
		OperationID: op1,
		Allocations: []inventory.Allocation{
			{BatchID: batch1.ID, QuantityGrams: "30.000"},
			{BatchID: batch2.ID, QuantityGrams: "20.000"},
		},
	}
	first, replay, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, req1)
	if err != nil || replay || first.Status != "consumed" {
		t.Fatalf("initial confirm = %+v replay=%v err=%v", first, replay, err)
	}
	again, replay, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, req1)
	if err != nil || !replay || again.ID != first.ID {
		t.Fatalf("exact retry = %+v replay=%v err=%v", again, replay, err)
	}
	// Reordered allocations + trimmed decimal strings normalize to identical canonical payload.
	reordered, replay, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, inventory.ConfirmConsumptionRequest{
		OperationID: op1,
		Allocations: []inventory.Allocation{
			{BatchID: batch2.ID, QuantityGrams: "20"},
			{BatchID: batch1.ID, QuantityGrams: "30.0"},
		},
	})
	if err != nil || !replay || reordered.ID != first.ID {
		t.Fatalf("canonical equivalent retry = %+v replay=%v err=%v", reordered, replay, err)
	}

	// Same operationId with changed quantities -> ErrConflict.
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, inventory.ConfirmConsumptionRequest{
		OperationID: op1,
		Allocations: []inventory.Allocation{
			{BatchID: batch1.ID, QuantityGrams: "25.000"},
			{BatchID: batch2.ID, QuantityGrams: "25.000"},
		},
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("changed payload with same operationId err = %v, want ErrConflict", err)
	}

	// Same operationId reused against a different preparation -> ErrConflict, leaving prep2 untouched.
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep2.ID, req1); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("reused operationId on second preparation err = %v, want ErrConflict", err)
	}
	prep2Check, err := svc.GetPreparation(t.Context(), dispensary, prep2.ID)
	if err != nil || prep2Check.Status != "prepared" {
		t.Fatalf("prep2 altered after operationId conflict: %+v err=%v", prep2Check, err)
	}

	// New distinct operationId on already-consumed prep1 -> ErrConflict.
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prep1.ID, inventory.ConfirmConsumptionRequest{
		OperationID: "7c4a1b9e-2005-4c9a-8a11-111111111199",
		Allocations: req1.Allocations,
	}); !errors.Is(err, inventory.ErrConflict) {
		t.Fatalf("distinct operationId on already-consumed prep1 err = %v, want ErrConflict", err)
	}

	// Verify stock deducted strictly once and audit written strictly once for prep1.
	var rem1, rem2 string
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batch1.ID).Scan(&rem1); err != nil || rem1 != "470.000" {
		t.Fatalf("batch1 after D-CON-02 = %q err=%v, want 470.000", rem1, err)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batch2.ID).Scan(&rem2); err != nil || rem2 != "480.000" {
		t.Fatalf("batch2 after D-CON-02 = %q err=%v, want 480.000", rem2, err)
	}
	var prep1Audits int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='preparation' AND object_id=$1 AND action='preparation.consumed'`, prep1.ID).Scan(&prep1Audits); err != nil || prep1Audits != 1 {
		t.Fatalf("prep1 consumed audits = %d err=%v, want 1", prep1Audits, err)
	}

	// 3. Concurrent same-operationId retry race: 1 commits (replay=false), 1 replays (replay=true), 1 deduction, 1 audit.
	type outcome struct {
		replay bool
		err    error
	}
	opSameRace := "7c4a1b9e-2005-4c9a-8a11-222222222222"
	sameRaceCh := make(chan outcome, 2)
	var wgSame sync.WaitGroup
	for i := 0; i < 2; i++ {
		wgSame.Add(1)
		go func() {
			defer wgSame.Done()
			_, isReplay, err := svc.ConfirmConsumption(t.Context(), dispensary, prepSameOpRace.ID, inventory.ConfirmConsumptionRequest{
				OperationID: opSameRace,
				Allocations: []inventory.Allocation{{BatchID: batch1.ID, QuantityGrams: "50.000"}},
			})
			sameRaceCh <- outcome{replay: isReplay, err: err}
		}()
	}
	wgSame.Wait()
	close(sameRaceCh)
	freshCount, replayCount := 0, 0
	for res := range sameRaceCh {
		if res.err != nil {
			t.Fatalf("concurrent same-operationId retry failed: %v", res.err)
		}
		if res.replay {
			replayCount++
		} else {
			freshCount++
		}
	}
	if freshCount != 1 || replayCount != 1 {
		t.Fatalf("concurrent same-operationId counts: fresh=%d replay=%d, want 1 and 1", freshCount, replayCount)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batch1.ID).Scan(&rem1); err != nil || rem1 != "420.000" {
		t.Fatalf("batch1 after concurrent same-op race = %q err=%v, want 420.000", rem1, err)
	}
	var sameRaceAudits int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='preparation' AND object_id=$1 AND action='preparation.consumed'`, prepSameOpRace.ID).Scan(&sameRaceAudits); err != nil || sameRaceAudits != 1 {
		t.Fatalf("same-op race audits = %d err=%v, want 1", sameRaceAudits, err)
	}

	// 4. D-CON-04: Concurrent distinct-operationId race on the same preparation: 1 commits, 1 conflicts, 1 deduction, 1 audit.
	distinctOps := []string{"7c4a1b9e-2005-4c9a-8a11-333333333331", "7c4a1b9e-2005-4c9a-8a11-333333333332"}
	distinctCh := make(chan error, 2)
	var wgDistinct sync.WaitGroup
	for _, op := range distinctOps {
		wgDistinct.Add(1)
		go func(opID string) {
			defer wgDistinct.Done()
			_, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prepDistinctOpRace.ID, inventory.ConfirmConsumptionRequest{
				OperationID: opID,
				Allocations: []inventory.Allocation{{BatchID: batch2.ID, QuantityGrams: "50.000"}},
			})
			distinctCh <- err
		}(op)
	}
	wgDistinct.Wait()
	close(distinctCh)
	distinctOK, distinctConflict := 0, 0
	for err := range distinctCh {
		if err == nil {
			distinctOK++
		} else if errors.Is(err, inventory.ErrConflict) {
			distinctConflict++
		} else {
			t.Fatalf("D-CON-04 unexpected error: %v", err)
		}
	}
	if distinctOK != 1 || distinctConflict != 1 {
		t.Fatalf("D-CON-04 race results: ok=%d conflict=%d, want 1 and 1", distinctOK, distinctConflict)
	}
	if err := pool.QueryRow(t.Context(), `SELECT remaining_grams::text FROM stock_batches WHERE id=$1`, batch2.ID).Scan(&rem2); err != nil || rem2 != "430.000" {
		t.Fatalf("batch2 after D-CON-04 = %q err=%v, want 430.000", rem2, err)
	}
	var distinctOpsCount, distinctAudits int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM consumption_operations WHERE preparation_id=$1`, prepDistinctOpRace.ID).Scan(&distinctOpsCount); err != nil || distinctOpsCount != 1 {
		t.Fatalf("D-CON-04 consumption_operations count = %d err=%v, want 1", distinctOpsCount, err)
	}
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM audit_events WHERE object_type='preparation' AND object_id=$1 AND action='preparation.consumed'`, prepDistinctOpRace.ID).Scan(&distinctAudits); err != nil || distinctAudits != 1 {
		t.Fatalf("D-CON-04 audit count = %d err=%v, want 1", distinctAudits, err)
	}
}

func TestTaskINV06TraceabilityAndStockReport(t *testing.T) {
	pool := testutil.Postgres(t)
	svc := inventory.NewService(pool).WithClock(func() time.Time {
		return time.Date(2026, 10, 31, 9, 0, 0, 0, time.UTC)
	})

	dispensary := seedStaff(t, pool, "synthetic-inv06-dispensary", "dispensary")
	reader := seedStaff(t, pool, "synthetic-inv06-reader", "report_reader")
	reception := seedStaff(t, pool, "synthetic-inv06-reception", "receptionist")
	therapistA := seedStaff(t, pool, "synthetic-inv06-therapist-a", "therapist")
	therapistB := seedStaff(t, pool, "synthetic-inv06-therapist-b", "therapist")
	clinician := seedStaff(t, pool, "synthetic-inv06-clinician", "clinician")
	billing := seedStaff(t, pool, "synthetic-inv06-billing", "billing")
	admin := seedStaff(t, pool, "synthetic-inv06-admin", "administrator")

	patientA, sessionA := syntheticSession(t, pool, reception, therapistA)
	if _, err := pool.Exec(t.Context(), `UPDATE clinic_rooms SET code='INV06-ROOM-A' WHERE code='SYN-PREP-ROOM'`); err != nil {
		t.Fatal(err)
	}
	patientB, sessionB := syntheticSession(t, pool, reception, therapistB)
	if _, err := pool.Exec(t.Context(), `UPDATE clinic_rooms SET code='INV06-ROOM-B' WHERE code='SYN-PREP-ROOM'`); err != nil {
		t.Fatal(err)
	}

	itemAshwa, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code: "INV06-ASHWA", DisplayName: "Synthetic Ashwagandha Report",
	})
	if err != nil {
		t.Fatal(err)
	}
	itemGudu, err := svc.CreateItem(t.Context(), dispensary, inventory.CreateItemRequest{
		Code: "INV06-GUDU", DisplayName: "Synthetic Guduchi Report",
	})
	if err != nil {
		t.Fatal(err)
	}

	futureExp := "2027-06-30"
	expiredExp := "2026-10-30"
	batchAshwaA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV06-ASHWA-A", ReceivedGrams: "1000.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}
	batchAshwaB, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV06-ASHWA-B", ReceivedGrams: "500.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}
	batchAshwaBlocked, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV06-ASHWA-BLK", ReceivedGrams: "300.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.BlockBatch(t.Context(), dispensary, batchAshwaBlocked.ID, inventory.BlockBatchRequest{Reason: "Synthetic seal damage"}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV06-ASHWA-EXP", ReceivedGrams: "250.000", ExpiresAt: &expiredExp,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemAshwa.ID, BatchReference: "INV06-ASHWA-UNK", ReceivedGrams: "200.000", ExpiresAt: nil,
	}); err != nil {
		t.Fatal(err)
	}
	batchGuduA, err := svc.ReceiveBatch(t.Context(), dispensary, inventory.ReceiveBatchRequest{
		ItemID: itemGudu.ID, BatchReference: "INV06-GUDU-A", ReceivedGrams: "400.000", ExpiresAt: &futureExp,
	})
	if err != nil {
		t.Fatal(err)
	}

	recipe, err := svc.CreateRecipe(t.Context(), dispensary, inventory.RecipeRequest{
		Code: "INV06-REC", DisplayName: "Synthetic Traceability Mix", BaseYieldGrams: "100.000",
		Ingredients: []inventory.RecipeIngredientInput{
			{ItemID: itemAshwa.ID, QuantityGrams: "20.000"},
			{ItemID: itemGudu.ID, QuantityGrams: "15.000"},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	// Patient A confirmed split preparation (30g AshwaA + 20g AshwaB + 37.5g GuduA) + one unconsumed prepared snapshot.
	prepA, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID: patientA, SessionID: sessionA, RecipeID: recipe.ID, TargetYieldGrams: "250.000",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID: patientA, SessionID: sessionA, RecipeID: recipe.ID, TargetYieldGrams: "100.000",
	}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prepA.ID, inventory.ConfirmConsumptionRequest{
		OperationID: "7c4a1b9e-2006-4c9a-8a11-111111111111",
		Allocations: []inventory.Allocation{
			{BatchID: batchAshwaA.ID, QuantityGrams: "30.000"},
			{BatchID: batchAshwaB.ID, QuantityGrams: "20.000"},
			{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
		},
	}); err != nil {
		t.Fatalf("confirm prepA: %v", err)
	}

	// Patient B confirmed preparation using batchAshwaA (50g) + batchGuduA (37.5g).
	prepB, err := svc.SavePreparation(t.Context(), dispensary, inventory.SavePreparationRequest{
		PatientID: patientB, SessionID: sessionB, RecipeID: recipe.ID, TargetYieldGrams: "250.000",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := svc.ConfirmConsumption(t.Context(), dispensary, prepB.ID, inventory.ConfirmConsumptionRequest{
		OperationID: "7c4a1b9e-2006-4c9a-8a11-222222222222",
		Allocations: []inventory.Allocation{
			{BatchID: batchAshwaA.ID, QuantityGrams: "50.000"},
			{BatchID: batchGuduA.ID, QuantityGrams: "37.500"},
		},
	}); err != nil {
		t.Fatalf("confirm prepB: %v", err)
	}

	// D-TRC-01: Forward batch-to-patient cursor pagination (limit=1) traverses both recipients cleanly.
	seenForward := map[string]string{}
	cursor := ""
	pages := 0
	for {
		page, err := svc.TraceBatchPage(t.Context(), reader, batchAshwaA.ID, 1, cursor)
		if err != nil {
			t.Fatalf("TraceBatchPage page %d: %v", pages, err)
		}
		pages++
		if len(page.Items) != 1 {
			t.Fatalf("TraceBatchPage page %d len=%d, want 1", pages, len(page.Items))
		}
		row := page.Items[0]
		if _, dup := seenForward[row.PreparationID]; dup {
			t.Fatalf("duplicate row in forward pagination: %+v", row)
		}
		seenForward[row.PreparationID] = row.QuantityGrams
		if page.NextCursor == nil {
			break
		}
		cursor = *page.NextCursor
		if pages > 5 {
			t.Fatalf("pagination did not terminate")
		}
	}
	if pages != 2 || seenForward[prepA.ID] != "30.000" || seenForward[prepB.ID] != "50.000" {
		t.Fatalf("D-TRC-01 forward trace mismatch: pages=%d rows=%+v", pages, seenForward)
	}

	// Malformed trace cursor rejected with ErrValidation.
	if _, err := svc.TraceBatchPage(t.Context(), reader, batchAshwaA.ID, 10, "not-valid-cursor"); !errors.Is(err, inventory.ErrValidation) {
		t.Fatalf("bad cursor err = %v, want ErrValidation", err)
	}

	// D-TRC-02: Reverse patient-to-batch cursor pagination returns 3 confirmed batches for patientA and excludes unconsumed snapshot.
	seenReverse := map[string]string{}
	cursor = ""
	pages = 0
	for {
		page, err := svc.TracePatientPage(t.Context(), reader, patientA, 2, cursor)
		if err != nil {
			t.Fatalf("TracePatientPage page %d: %v", pages, err)
		}
		pages++
		for _, row := range page.Items {
			if row.PreparationID != prepA.ID {
				t.Fatalf("unconsumed or wrong preparation leaked into patientA trace: %+v", row)
			}
			key := row.PreparationID + ":" + row.BatchID
			if _, dup := seenReverse[key]; dup {
				t.Fatalf("duplicate row in reverse pagination: %+v", row)
			}
			seenReverse[key] = row.QuantityGrams
		}
		if page.NextCursor == nil {
			break
		}
		cursor = *page.NextCursor
	}
	if pages != 2 || len(seenReverse) != 3 {
		t.Fatalf("D-TRC-02 reverse trace mismatch: pages=%d rows=%+v", pages, seenReverse)
	}

	// D-TRC-03: StockAvailabilityReport separates consumable, blocked, expired, and unknownExpiry grams per item and overall.
	fullReport, err := svc.StockAvailabilityReport(t.Context(), reader, "")
	if err != nil {
		t.Fatalf("StockAvailabilityReport unfiltered: %v", err)
	}
	// Ashwa remaining eligible: (1000 - 30 - 50) + (500 - 20) = 920 + 480 = 1400.000
	// Gudu remaining eligible: 400 - 37.5 - 37.5 = 325.000 -> total consumable = 1725.000
	if fullReport.ClinicDate != "2026-10-31" || fullReport.FilterItemID != nil {
		t.Fatalf("unexpected report metadata: %+v", fullReport)
	}
	if fullReport.Totals.ConsumableGrams != "1725.000" || fullReport.Totals.BlockedGrams != "300.000" ||
		fullReport.Totals.ExpiredGrams != "250.000" || fullReport.Totals.UnknownExpiryGrams != "200.000" {
		t.Fatalf("unexpected full stock report totals: %+v", fullReport.Totals)
	}

	filteredReport, err := svc.StockAvailabilityReport(t.Context(), dispensary, itemAshwa.ID)
	if err != nil {
		t.Fatalf("StockAvailabilityReport filtered: %v", err)
	}
	if filteredReport.FilterItemID == nil || *filteredReport.FilterItemID != itemAshwa.ID || len(filteredReport.Items) != 1 {
		t.Fatalf("unexpected filtered report metadata/items: %+v", filteredReport)
	}
	ashwaItem := filteredReport.Items[0]
	if ashwaItem.ConsumableGrams != "1400.000" || ashwaItem.BlockedGrams != "300.000" ||
		ashwaItem.ExpiredGrams != "250.000" || ashwaItem.UnknownExpiryGrams != "200.000" || ashwaItem.BatchCount != 5 {
		t.Fatalf("unexpected Ashwagandha item report: %+v", ashwaItem)
	}

	// Unauthorized roles denied stock availability report (IAM-03/04).
	for _, actor := range []string{reception, billing, therapistA, clinician, admin} {
		if _, err := svc.StockAvailabilityReport(t.Context(), actor, ""); !errors.Is(err, inventory.ErrForbidden) {
			t.Fatalf("actor %s StockAvailabilityReport err = %v, want ErrForbidden", actor, err)
		}
	}
}
