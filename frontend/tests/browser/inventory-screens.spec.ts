import { expect, test, type Page } from "@playwright/test";

const ITEM_ASHWA = "10938471-2938-4819-9182-736451928374";
const ITEM_GUDU = "20938471-2938-4819-9182-736451928375";
const BATCH_ASHWA_A = "b1111111-2222-4333-8444-555555555555";
const BATCH_ASHWA_B = "b2222222-2222-4333-8444-555555555556";
const BATCH_ASHWA_BLK = "b3333333-2222-4333-8444-555555555557";
const BATCH_ASHWA_EXP = "b4444444-2222-4333-8444-555555555558";
const BATCH_ASHWA_UNK = "b5555555-2222-4333-8444-555555555559";
const BATCH_GUDU_A = "b6666666-2222-4333-8444-555555555560";
const RECIPE_ID = "55123910-1293-4819-9182-192837465099";
const PATIENT_ID = "30ad6d29-79b0-4028-93c4-614df48ec3ea";
const SESSION_ID = "88123910-1293-4819-9182-192837465001";
const PREP_ID = "99123910-1293-4819-9182-192837465111";

type MockInventoryState = {
  items: Record<string, unknown>[];
  batches: Record<string, unknown>[];
  recipes: Record<string, unknown>[];
  preparations: Record<string, unknown>[];
  confirmAttempts: { operationId: string; allocations: unknown[] }[];
  failFirstConfirm: boolean;
  traceCursors: (string | null)[];
};

async function setupDispensaryFixture(page: Page, opts?: { failFirstConfirm?: boolean }) {
  const state: MockInventoryState = {
    items: [
      {
        id: ITEM_ASHWA, code: "BOT-ASHWA-001", displayName: "Ashwagandha Root",
        baseUnit: "g", active: true, createdBy: "d-dispensary",
        createdAt: "2026-10-31T08:00:00Z", updatedAt: "2026-10-31T08:00:00Z",
      },
      {
        id: ITEM_GUDU, code: "BOT-GUDU-002", displayName: "Guduchi Stem",
        baseUnit: "g", active: true, createdBy: "d-dispensary",
        createdAt: "2026-10-31T08:00:00Z", updatedAt: "2026-10-31T08:00:00Z",
      },
    ],
    batches: [
      {
        id: BATCH_ASHWA_A, itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root",
        batchReference: "CLN-BATCH-A01", receivedGrams: "1000.000", remainingGrams: "1000.000",
        expiresAt: "2027-06-30", blocked: false, blockReason: null, eligibility: "eligible",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:10:00Z",
      },
      {
        id: BATCH_ASHWA_B, itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root",
        batchReference: "CLN-BATCH-A02", receivedGrams: "500.000", remainingGrams: "500.000",
        expiresAt: "2027-06-30", blocked: false, blockReason: null, eligibility: "eligible",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:11:00Z",
      },
      {
        id: BATCH_GUDU_A, itemId: ITEM_GUDU, itemCode: "BOT-GUDU-002", itemDisplayName: "Guduchi Stem",
        batchReference: "CLN-BATCH-G01", receivedGrams: "400.000", remainingGrams: "400.000",
        expiresAt: "2027-06-30", blocked: false, blockReason: null, eligibility: "eligible",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:12:00Z",
      },
      {
        id: BATCH_ASHWA_BLK, itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root",
        batchReference: "CLN-BATCH-BLK", receivedGrams: "300.000", remainingGrams: "300.000",
        expiresAt: "2027-06-30", blocked: true, blockReason: "Seal damaged", eligibility: "blocked",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:13:00Z",
      },
      {
        id: BATCH_ASHWA_EXP, itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root",
        batchReference: "CLN-BATCH-EXP", receivedGrams: "250.000", remainingGrams: "250.000",
        expiresAt: "2026-10-30", blocked: false, blockReason: null, eligibility: "expired",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:14:00Z",
      },
      {
        id: BATCH_ASHWA_UNK, itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root",
        batchReference: "CLN-BATCH-UNK", receivedGrams: "200.000", remainingGrams: "200.000",
        expiresAt: null, blocked: false, blockReason: null, eligibility: "unknown_expiry",
        receivedBy: "d-dispensary", receivedAt: "2026-10-31T08:15:00Z",
      },
    ],
    recipes: [],
    preparations: [
      {
        id: PREP_ID, patientId: PATIENT_ID, sessionId: SESSION_ID, recipeId: RECIPE_ID,
        recipeVersion: 1, targetYieldGrams: "250.000", status: "prepared",
        preparedBy: "d-dispensary", preparedAt: "2026-10-31T08:40:00Z",
        consumedBy: null, consumedAt: null, operationId: null,
        snapshot: [
          { itemId: ITEM_ASHWA, itemCode: "BOT-ASHWA-001", itemDisplayName: "Ashwagandha Root", baseQuantityGrams: "20.000", requiredGrams: "50.000" },
          { itemId: ITEM_GUDU, itemCode: "BOT-GUDU-002", itemDisplayName: "Guduchi Stem", baseQuantityGrams: "15.000", requiredGrams: "37.500" },
        ],
        consumptions: [],
      },
    ],
    confirmAttempts: [],
    failFirstConfirm: Boolean(opts?.failFirstConfirm),
    traceCursors: [],
  };

  await page.route("**/api/v1/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;

    if (path === "/api/v1/auth/session") {
      return route.fulfill({
        json: {
          staffId: "d-dispensary",
          roles: ["dispensary"],
          csrfToken: "synthetic-csrf-token",
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
        },
      });
    }
    if (path === "/api/v1/inventory/items" && req.method() === "GET") {
      return route.fulfill({ json: { items: state.items, nextCursor: null } });
    }
    if (path === "/api/v1/inventory/batches" && req.method() === "GET") {
      const eligibleOnly = url.searchParams.get("eligibleOnly") === "true";
      const items = eligibleOnly
        ? state.batches.filter(b => b.eligibility === "eligible")
        : state.batches;
      return route.fulfill({
        json: {
          items,
          clinicDate: "2026-10-31",
          summary: {
            eligibleGrams: "1900.000",
            blockedGrams: "300.000",
            expiredGrams: "250.000",
            unknownExpiryGrams: "200.000",
          },
          nextCursor: null,
        },
      });
    }
    if (path === "/api/v1/inventory/batches" && req.method() === "POST") {
      const body = req.postDataJSON() as { itemId: string; batchReference: string; receivedGrams: string; expiresAt: string | null };
      const created = {
        id: "b7777777-2222-4333-8444-555555555561",
        itemId: body.itemId,
        itemCode: "BOT-ASHWA-001",
        itemDisplayName: "Ashwagandha Root",
        batchReference: body.batchReference,
        receivedGrams: body.receivedGrams,
        remainingGrams: body.receivedGrams,
        expiresAt: body.expiresAt,
        blocked: false,
        blockReason: null,
        eligibility: body.expiresAt ? "eligible" : "unknown_expiry",
        receivedBy: "d-dispensary",
        receivedAt: "2026-10-31T08:20:00Z",
      };
      state.batches = [created, ...state.batches];
      return route.fulfill({ status: 201, json: created });
    }
    if (path.endsWith("/block") && req.method() === "POST") {
      const batchId = path.split("/")[5];
      const body = req.postDataJSON() as { reason: string };
      let updated: Record<string, unknown> | undefined;
      state.batches = state.batches.map(b => {
        if (b.id !== batchId) return b;
        updated = { ...b, blocked: true, blockReason: body.reason, eligibility: "blocked" };
        return updated;
      });
      return route.fulfill({ status: 200, json: updated });
    }
    if (path === "/api/v1/recipes" && req.method() === "GET") {
      return route.fulfill({ json: { items: state.recipes } });
    }
    if (path === "/api/v1/recipes" && req.method() === "POST") {
      const body = req.postDataJSON() as { code: string; displayName: string; baseYieldGrams: string; ingredients: { itemId: string; quantityGrams: string }[] };
      const created = {
        id: RECIPE_ID,
        code: body.code.toUpperCase(),
        displayName: body.displayName,
        baseYieldGrams: body.baseYieldGrams,
        version: 1,
        active: true,
        ingredients: body.ingredients.map(ing => {
          const item = state.items.find(i => i.id === ing.itemId) as { code: string; displayName: string };
          return {
            itemId: ing.itemId,
            itemCode: item.code,
            itemDisplayName: item.displayName,
            quantityGrams: ing.quantityGrams,
          };
        }),
      };
      state.recipes = [created];
      return route.fulfill({ status: 201, json: created });
    }
    if (path === "/api/v1/preparations" && req.method() === "GET") {
      return route.fulfill({ json: { items: state.preparations } });
    }
    if (path === "/api/v1/preparations" && req.method() === "POST") {
      const created = state.preparations[0];
      return route.fulfill({ status: 201, json: created });
    }
    if (path === `/api/v1/preparations/${PREP_ID}/confirm-consumption` && req.method() === "POST") {
      const body = req.postDataJSON() as { operationId: string; allocations: { batchId: string; quantityGrams: string }[] };
      state.confirmAttempts.push(body);
      if (state.failFirstConfirm && state.confirmAttempts.length === 1) {
        return route.fulfill({ status: 500, json: { error: { code: "internal_error", message: "Transient server failure." } } });
      }
      const confirmed = {
        ...state.preparations[0],
        status: "consumed",
        consumedBy: "d-dispensary",
        consumedAt: "2026-10-31T08:45:00Z",
        operationId: body.operationId,
        consumptions: body.allocations.map(a => ({
          batchId: a.batchId,
          itemId: a.batchId === BATCH_GUDU_A ? ITEM_GUDU : ITEM_ASHWA,
          quantityGrams: a.quantityGrams,
          confirmedAt: "2026-10-31T08:45:00Z",
        })),
      };
      state.preparations = [confirmed];
      return route.fulfill({ status: 200, json: confirmed });
    }
    if (path === `/api/v1/reports/inventory/traceability/batches/${BATCH_ASHWA_A}` && req.method() === "GET") {
      const cursor = url.searchParams.get("cursor");
      state.traceCursors.push(cursor);
      if (!cursor) {
        return route.fulfill({
          json: {
            items: [{
              patientId: PATIENT_ID, patientDisplayName: "Synthetic Patient One",
              sessionId: SESSION_ID, preparationId: PREP_ID,
              batchId: BATCH_ASHWA_A, batchReference: "CLN-BATCH-A01",
              quantityGrams: "30.000", confirmedBy: "d-dispensary", confirmedAt: "2026-10-31T08:45:00Z",
            }],
            nextCursor: "cursor-page-2",
          },
        });
      }
      return route.fulfill({
        json: {
          items: [{
            patientId: "30ad6d29-79b0-4028-93c4-614df48ec3eb", patientDisplayName: "Synthetic Patient Two",
            sessionId: "88123910-1293-4819-9182-192837465002", preparationId: "99123910-1293-4819-9182-192837465112",
            batchId: BATCH_ASHWA_A, batchReference: "CLN-BATCH-A01",
            quantityGrams: "50.000", confirmedBy: "d-dispensary", confirmedAt: "2026-10-31T08:30:00Z",
          }],
          nextCursor: null,
        },
      });
    }
    return route.fulfill({ status: 403, json: { error: { code: "forbidden" } } });
  });

  await page.goto("/inventory");
  return state;
}

test("Screen 01 shows eligibility categories, receives and blocks batches without FEFO controls", async ({ page }) => {
  await setupDispensaryFixture(page);

  const summary = page.getByRole("region", { name: "Inventory summary metrics" });
  await expect(summary.getByText("1900.000 g", { exact: true })).toBeVisible();
  await expect(summary.getByText("300.000 g", { exact: true })).toBeVisible();
  await expect(summary.getByText("250.000 g", { exact: true })).toBeVisible();
  await expect(summary.getByText("200.000 g", { exact: true })).toBeVisible();

  const batchTable = page.getByRole("region", { name: "Stock batch results" });
  await expect(batchTable.getByRole("row", { name: /CLN-BATCH-A01/ })).toBeVisible();
  await expect(batchTable.getByRole("row", { name: /CLN-BATCH-BLK/ })).toBeVisible();
  await expect(batchTable.getByRole("row", { name: /CLN-BATCH-EXP/ })).toBeVisible();
  await expect(batchTable.getByRole("row", { name: /CLN-BATCH-UNK/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /FEFO|Auto-pick|Reserve stock/i })).toHaveCount(0);

  await page.getByLabel(/Batch reference/).fill("CLN-BATCH-NEW-01");
  await page.getByLabel(/Received quantity in grams/).fill("125.500");
  await page.getByRole("button", { name: "Receive Stock Batch" }).click();
  await expect(page.getByRole("status").filter({ hasText: "CLN-BATCH-NEW-01" })).toBeVisible();

  await page.getByLabel("Block Stock Batch (INV-02)").selectOption(BATCH_ASHWA_B);
  await page.getByLabel(/Mandatory block reason/).fill("Moisture check failed");
  await page.getByRole("button", { name: "Block Selected Batch" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moisture check failed" })).toBeVisible();
});

test("Screen 02 creates flat recipes, previews Round Half Up scaling, and saves undeducted snapshots", async ({ page }) => {
  await setupDispensaryFixture(page);
  await page.getByRole("button", { name: /02 · Flat Recipes/ }).click();

  await page.getByLabel("Recipe code").fill("REC-ASHWA-GUDU-01");
  await page.getByLabel("Display name").fill("Synthetic Decoction Mix");
  await page.getByLabel("Base yield · grams").fill("100.000");
  await page.getByLabel("Ingredient 1").selectOption(ITEM_ASHWA);
  await page.locator("#ingredient-grams-0").fill("20.000");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  await page.getByLabel("Ingredient 2").selectOption(ITEM_GUDU);
  await page.locator("#ingredient-grams-1").fill("15.000");
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Flat recipe created." })).toBeVisible();

  // Client validation rejects >3 decimals without issuing a write.
  await page.getByLabel("Patient ID").fill(PATIENT_ID);
  await page.getByLabel("Session ID").fill(SESSION_ID);
  await page.getByLabel("Recipe", { exact: true }).selectOption(RECIPE_ID);
  await page.getByLabel("Target yield · grams").fill("250.0001");
  await page.getByRole("button", { name: "Save immutable snapshot" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "at most 3 decimal places" })).toBeVisible();

  // Valid target yield previews D-PRE-01 Round Half Up scaling (50.000 g & 37.500 g).
  await page.getByLabel("Target yield · grams").fill("250.000");
  const preview = page.getByRole("region", { name: "Scaled ingredient preview" });
  await expect(preview.getByRole("cell", { name: "50.000 g" })).toBeVisible();
  await expect(preview.getByRole("cell", { name: "37.500 g" })).toBeVisible();

  await page.getByRole("button", { name: "Save immutable snapshot" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preparation saved. No stock was reserved or deducted." })).toBeVisible();
  await expect(page.getByText("Prepared · No Stock Deducted")).toBeVisible();
  await expect(page.getByRole("region", { name: "Saved preparation snapshot" }).getByRole("cell", { name: "50.000 g" })).toBeVisible();
});

test("Screen 03 reconciles manual split allocations and preserves operationId for safe retry after failure", async ({ page }) => {
  const state = await setupDispensaryFixture(page, { failFirstConfirm: true });
  await page.getByRole("button", { name: /03 · Prepared vs\. Consumed/ }).click();

  await page.getByLabel("Patient ID").fill(PATIENT_ID);
  await page.getByRole("button", { name: "Load preparations" }).click();
  await page.getByLabel("Preparation", { exact: true }).selectOption(PREP_ID);
  await expect(page.getByText("Prepared · No Stock Deducted")).toBeVisible();

  const opField = page.getByLabel("Operation ID");
  const initialOperationId = await opField.inputValue();
  expect(initialOperationId).toMatch(/^[0-9a-f-]{36}$/i);

  // Split Ashwagandha across two eligible batches (30.000 + 20.000 = 50.000) + Guduchi (37.500).
  await page.locator("#allocation-batch-0").selectOption(BATCH_ASHWA_A);
  await page.locator("#allocation-grams-0").fill("30.000");
  await page.getByRole("button", { name: "Add batch" }).click();
  await page.locator("#allocation-batch-1").selectOption(BATCH_ASHWA_B);
  await page.locator("#allocation-grams-1").fill("20.000");
  await page.getByRole("button", { name: "Add batch" }).click();
  await page.locator("#allocation-batch-2").selectOption(BATCH_GUDU_A);
  await page.locator("#allocation-grams-2").fill("37.500");

  const reconciliation = page.getByRole("region", { name: "Allocation reconciliation" });
  await expect(reconciliation.getByRole("cell", { name: "Matched" })).toHaveCount(2);

  // First attempt fails with 500; operationId must stay unchanged and no auto-retry may occur.
  await page.getByRole("button", { name: "Confirm actual consumption" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Keep the same operation ID" })).toBeVisible();
  expect(state.confirmAttempts).toHaveLength(1);
  await expect(opField).toHaveValue(initialOperationId);

  // Switching to Tab 01 and returning to Tab 03 must preserve the same operationId and entered allocations.
  await page.getByRole("button", { name: /01 · Items & Stock Batches/ }).click();
  await page.getByRole("button", { name: /03 · Prepared vs\. Consumed/ }).click();
  await expect(opField).toHaveValue(initialOperationId);
  await expect(page.locator("#allocation-grams-0")).toHaveValue("30.000");

  // Manual retry sends exact same operationId and transitions to Consumed · Stock Deducted.
  await page.getByRole("button", { name: "Confirm actual consumption" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Consumption confirmed." })).toBeVisible();
  expect(state.confirmAttempts).toHaveLength(2);
  expect(state.confirmAttempts[1].operationId).toBe(initialOperationId);
  await expect(page.getByText("Consumed · Stock Deducted")).toBeVisible();
  await expect(page.getByText(new RegExp(initialOperationId))).toBeVisible();
  await expect(page.getByRole("region", { name: "Recorded batch consumptions" }).getByRole("cell", { name: "37.500 g" })).toBeVisible();
});

for (const width of [1366, 1024]) {
  test(`Screen 04 paginates batch traceability and fits cleanly at ${width}x768`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    const state = await setupDispensaryFixture(page);
    await page.getByRole("button", { name: /04 · Bidirectional Traceability/ }).click();

    await page.getByLabel("Batch ID").fill(BATCH_ASHWA_A);
    await page.getByRole("button", { name: "Trace confirmed use" }).click();

    const results = page.getByRole("region", { name: "Traceability results" });
    await expect(results.getByRole("cell", { name: /Synthetic Patient One/ })).toBeVisible();
    await page.getByRole("button", { name: "Load next trace page" }).click();
    await expect(results.getByRole("cell", { name: /Synthetic Patient Two/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Load next trace page" })).toHaveCount(0);
    expect(state.traceCursors).toEqual([null, "cursor-page-2"]);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
