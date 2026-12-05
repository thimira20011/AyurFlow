import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const origin = "https://localhost:3443";
const roles = ["administrator", "receptionist", "clinician", "therapist", "dispensary", "billing", "report_reader"] as const;
type Role = typeof roles[number];
type StaffFixture = { accounts: Record<Role, string>; password: string; prefix: string };

async function mutate(
  api: APIRequestContext,
  method: "post" | "patch",
  route: string,
  expectedStatus: number,
  data?: object,
) {
  const session = await api.get("/api/v1/auth/session");
  expect(session.status(), "session refresh").toBe(200);
  const { csrfToken } = await session.json();
  const response = await api[method](`/api/v1${route}`, {
    headers: { Origin: origin, "X-CSRF-Token": csrfToken },
    data,
  });
  if (response.status() !== expectedStatus) {
    const body = await response.text();
    expect(response.status(), `${method.toUpperCase()} ${route} body=${body}`).toBe(expectedStatus);
  }
  return response;
}

test("AT08–AT11: full-stack inventory batches, immutable snapshots, split retries, paginated trace and stock report", async ({ playwright, browser }) => {
  const fixture = JSON.parse(readFileSync("../.cache/auth-e2e/fixture.json", "utf8")) as StaffFixture;
  const tag = randomUUID().slice(0, 8).toUpperCase();
  const contexts = new Map<Role, APIRequestContext>();
  const staff = new Map<Role, string>();
  const api = (role: Role) => contexts.get(role)!;

  try {
    for (const role of roles) {
      const context = await playwright.request.newContext({ baseURL: origin, ignoreHTTPSErrors: true });
      contexts.set(role, context);
      const res = await context.post("/api/v1/auth/login", {
        headers: { Origin: origin },
        data: { loginIdentifier: fixture.accounts[role], password: fixture.password },
      });
      expect(res.status(), `sign in as ${role}`).toBe(200);
      staff.set(role, (await res.json()).staffId);
    }

    const reception = api("receptionist");
    const admin = api("administrator");
    const doctor = api("clinician");
    const therapist = api("therapist");
    const dispenser = api("dispensary");
    const reporter = api("report_reader");

    // Prerequisite: synthetic patient + approved stage + started session on an isolated future day (+4d).
    const { patient, session } = await test.step("create synthetic clinical and started therapy session prerequisites", async () => {
      const phoneDigits = String(10000000 + Math.floor(Math.random() * 89999999));
      const patientRes = await mutate(reception, "post", "/patients", 201, {
        displayName: `Synthetic Inventory AT08 ${tag}`,
        birthDate: "1991-06-15",
        gender: "FEMALE",
        phone: `+947${phoneDigits}`,
      });
      const patient = await patientRes.json();

      await mutate(admin, "post", `/patients/${patient.id}/clinical-assignments`, 201, {
        clinicianId: staff.get("clinician"),
      });
      const draft = await (await mutate(doctor, "post", `/patients/${patient.id}/consultations`, 201, {
        draftText: `Synthetic AT08–AT11 consultation ${tag}`,
      })).json();
      await mutate(doctor, "post", `/consultations/${draft.id}/sign`, 200, { version: draft.version });

      const plan = await (await mutate(doctor, "post", `/patients/${patient.id}/plans`, 201, {
        sourceConsultationId: draft.id,
      })).json();
      const detail = await (await doctor.get(`/api/v1/plans/${plan.id}`)).json();
      const stage = detail.stages.find((s: { ordinal: number }) => s.ordinal === 1);
      const startedPlan = await (await mutate(doctor, "post", `/plans/${plan.id}/start`, 200, { version: plan.version })).json();
      await mutate(doctor, "post", `/plans/${plan.id}/stages/${stage.id}/approve`, 200, {
        version: startedPlan.version,
        confirmedChecks: stage.requiredChecks,
      });

      const room = await (await mutate(reception, "post", "/rooms", 201, {
        code: `INV8-${tag}`,
        name: `Synthetic Inventory Room ${tag}`,
      })).json();
      const futureDay = new Date(Date.now() + 4 * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
      const windowStart = `${futureDay}T03:30:00Z`;
      const windowEnd = `${futureDay}T09:30:00Z`;
      await mutate(reception, "post", "/availability", 201, { roomId: room.id, startsAt: windowStart, endsAt: windowEnd });
      await mutate(reception, "post", "/availability", 201, { therapistId: staff.get("therapist"), startsAt: windowStart, endsAt: windowEnd });
      const booked = await (await mutate(reception, "post", "/sessions", 201, {
        patientId: patient.id,
        planId: plan.id,
        stageId: stage.id,
        roomId: room.id,
        therapistId: staff.get("therapist"),
        startsAt: `${futureDay}T04:00:00Z`,
        endsAt: `${futureDay}T05:00:00Z`,
      })).json();
      const startedSession = await (await mutate(therapist, "post", `/sessions/${booked.id}/start`, 200)).json();
      return { patient, session: startedSession };
    });

    // AT08: Botanical items, batches, blocking, eligibility, and RBAC write denials.
    const { itemAshwa, itemGudu, batchAshwaA, batchAshwaB, batchAshwaBlocked, batchGuduA } = await test.step("AT08: receive batches, block with reason, verify eligibility totals and role boundaries", async () => {
      const itemAshwa = await (await mutate(dispenser, "post", "/inventory/items", 201, {
        code: `AT8-ASHWA-${tag}`,
        displayName: `Synthetic Ashwagandha ${tag}`,
      })).json();
      const itemGudu = await (await mutate(dispenser, "post", "/inventory/items", 201, {
        code: `AT8-GUDU-${tag}`,
        displayName: `Synthetic Guduchi ${tag}`,
      })).json();

      const futureExpiry = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      const pastExpiry = "2020-01-01";
      const batchAshwaA = await (await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemAshwa.id, batchReference: `AT8-LOT-A-${tag}`, receivedGrams: "1000.000", expiresAt: futureExpiry,
      })).json();
      const batchAshwaB = await (await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemAshwa.id, batchReference: `AT8-LOT-B-${tag}`, receivedGrams: "500.000", expiresAt: futureExpiry,
      })).json();
      const batchAshwaBlocked = await (await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemAshwa.id, batchReference: `AT8-LOT-BLK-${tag}`, receivedGrams: "300.000", expiresAt: futureExpiry,
      })).json();
      await mutate(dispenser, "post", `/inventory/batches/${batchAshwaBlocked.id}/block`, 200, {
        reason: "Synthetic packaging seal damaged",
      });
      await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemAshwa.id, batchReference: `AT8-LOT-EXP-${tag}`, receivedGrams: "250.000", expiresAt: pastExpiry,
      });
      await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemAshwa.id, batchReference: `AT8-LOT-UNK-${tag}`, receivedGrams: "200.000", expiresAt: null,
      });
      const batchGuduA = await (await mutate(dispenser, "post", "/inventory/batches", 201, {
        itemId: itemGudu.id, batchReference: `AT8-LOT-G-${tag}`, receivedGrams: "400.000", expiresAt: futureExpiry,
      })).json();

      // Administrator-only and receptionist cannot receive batches.
      for (const denied of [admin, reception]) {
        await mutate(denied, "post", "/inventory/batches", 403, {
          itemId: itemAshwa.id, batchReference: `AT8-DENIED-${tag}`, receivedGrams: "10.000", expiresAt: futureExpiry,
        });
      }

      // Stock availability report separates all four categories for itemAshwa.
      const stockRes = await reporter.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`);
      expect(stockRes.status()).toBe(200);
      expect(stockRes.headers()["cache-control"]).toBe("no-store");
      const stockReport = await stockRes.json();
      expect(stockReport.totals).toEqual({
        consumableGrams: "1500.000",
        blockedGrams: "300.000",
        expiredGrams: "250.000",
        unknownExpiryGrams: "200.000",
      });
      return { itemAshwa, itemGudu, batchAshwaA, batchAshwaB, batchAshwaBlocked, batchGuduA };
    });

    // AT09: Flat recipe, deterministic scaling, undeducted immutable snapshots.
    const { prep1, prep2 } = await test.step("AT09: create flat recipe, save undeducted snapshots, preserve snapshot after recipe edit", async () => {
      const recipe = await (await mutate(dispenser, "post", "/recipes", 201, {
        code: `AT9-REC-${tag}`,
        displayName: `Synthetic Decoction ${tag}`,
        baseYieldGrams: "100.000",
        ingredients: [
          { itemId: itemAshwa.id, quantityGrams: "20.000" },
          { itemId: itemGudu.id, quantityGrams: "15.000" },
        ],
      })).json();

      const prep1 = await (await mutate(dispenser, "post", "/preparations", 201, {
        patientId: patient.id, sessionId: session.id, recipeId: recipe.id, targetYieldGrams: "250.000",
      })).json();
      expect(prep1.status).toBe("prepared");
      expect(prep1.snapshot.map((s: { requiredGrams: string }) => s.requiredGrams)).toEqual(["50.000", "37.500"]);

      // Second preparation (will be confirmed later) + third preparation left unconsumed for AT11 exclusion test.
      const prep2 = await (await mutate(dispenser, "post", "/preparations", 201, {
        patientId: patient.id, sessionId: session.id, recipeId: recipe.id, targetYieldGrams: "250.000",
      })).json();
      await mutate(dispenser, "post", "/preparations", 201, {
        patientId: patient.id, sessionId: session.id, recipeId: recipe.id, targetYieldGrams: "100.000",
      });

      // Verify zero stock deduction after saving preparations.
      const stockAfterSave = await (await reporter.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`)).json();
      expect(stockAfterSave.totals.consumableGrams).toBe("1500.000");

      // Edit recipe to v2; saved prep1 snapshot must remain untouched at v1.
      const updatedRecipe = await (await mutate(dispenser, "patch", `/recipes/${recipe.id}`, 200, {
        code: recipe.code,
        displayName: `Revised Decoction ${tag}`,
        baseYieldGrams: "100.000",
        version: recipe.version,
        ingredients: [{ itemId: itemAshwa.id, quantityGrams: "40.000" }],
      })).json();
      expect(updatedRecipe.version).toBe(2);

      const reloadedPrep1 = await (await dispenser.get(`/api/v1/preparations/${prep1.id}`)).json();
      expect(reloadedPrep1.recipeVersion).toBe(1);
      expect(reloadedPrep1.snapshot.map((s: { requiredGrams: string }) => s.requiredGrams)).toEqual(["50.000", "37.500"]);
      return { prep1, prep2 };
    });

    // AT10: Blocked-batch rollback, split-batch atomic consumption, idempotent retry & changed-payload conflict.
    await test.step("AT10: reject blocked batch cleanly, confirm split batches atomically, and verify safe retry semantics", async () => {
      const failedOp = randomUUID();
      await mutate(dispenser, "post", `/preparations/${prep1.id}/confirm-consumption`, 409, {
        operationId: failedOp,
        allocations: [
          { batchId: batchAshwaA.id, quantityGrams: "30.000" },
          { batchId: batchAshwaBlocked.id, quantityGrams: "20.000" },
          { batchId: batchGuduA.id, quantityGrams: "37.500" },
        ],
      });
      const stockAfterRollback = await (await reporter.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`)).json();
      expect(stockAfterRollback.totals.consumableGrams).toBe("1500.000");

      const confirmOp = randomUUID();
      const splitPayload = {
        operationId: confirmOp,
        allocations: [
          { batchId: batchAshwaA.id, quantityGrams: "30.000" },
          { batchId: batchAshwaB.id, quantityGrams: "20.000" },
          { batchId: batchGuduA.id, quantityGrams: "37.500" },
        ],
      };
      const firstRes = await mutate(dispenser, "post", `/preparations/${prep1.id}/confirm-consumption`, 200, splitPayload);
      expect(firstRes.headers()["x-idempotent-replay"]).toBeUndefined();
      const confirmed1 = await firstRes.json();
      expect(confirmed1.status).toBe("consumed");

      // Identical retry returns 200 OK with X-Idempotent-Replay: true and zero additional deduction.
      const replayRes = await mutate(dispenser, "post", `/preparations/${prep1.id}/confirm-consumption`, 200, splitPayload);
      expect(replayRes.headers()["x-idempotent-replay"]).toBe("true");

      // Modified payload with same operationId conflicts (409).
      await mutate(dispenser, "post", `/preparations/${prep1.id}/confirm-consumption`, 409, {
        operationId: confirmOp,
        allocations: [
          { batchId: batchAshwaA.id, quantityGrams: "25.000" },
          { batchId: batchAshwaB.id, quantityGrams: "25.000" },
          { batchId: batchGuduA.id, quantityGrams: "37.500" },
        ],
      });

      // Confirm prep2 from batchAshwaA (50.000 g) + batchGuduA (37.500 g) so forward trace has 2 rows for pagination.
      await mutate(dispenser, "post", `/preparations/${prep2.id}/confirm-consumption`, 200, {
        operationId: randomUUID(),
        allocations: [
          { batchId: batchAshwaA.id, quantityGrams: "50.000" },
          { batchId: batchGuduA.id, quantityGrams: "37.500" },
        ],
      });
    });

    // AT11: Paginated forward/reverse traceability, stock report RBAC, and read-only /reports/inventory browser check.
    await test.step("AT11: traverse paginated traceability, verify stock report RBAC and read-only browser view", async () => {
      const page1Res = await reporter.get(`/api/v1/reports/inventory/traceability/batches/${batchAshwaA.id}?limit=1`);
      expect(page1Res.status()).toBe(200);
      expect(page1Res.headers()["cache-control"]).toBe("no-store");
      const page1 = await page1Res.json();
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();

      const page2Res = await reporter.get(`/api/v1/reports/inventory/traceability/batches/${batchAshwaA.id}?limit=1&cursor=${encodeURIComponent(page1.nextCursor)}`);
      expect(page2Res.status()).toBe(200);
      const page2 = await page2Res.json();
      expect(page2.items).toHaveLength(1);
      expect(page2.nextCursor).toBeNull();
      const tracedPreps = new Set([page1.items[0].preparationId, page2.items[0].preparationId]);
      expect(tracedPreps).toEqual(new Set([prep1.id, prep2.id]));

      // Reverse patient trace has 5 confirmed batch_consumptions (3 from prep1 + 2 from prep2) and excludes the 3rd unconsumed snapshot.
      const patientTrace = await (await reporter.get(`/api/v1/reports/inventory/traceability/patients/${patient.id}`)).json();
      expect(patientTrace.items).toHaveLength(5);
      expect(patientTrace.items.every((r: { preparationId: string }) => r.preparationId === prep1.id || r.preparationId === prep2.id)).toBe(true);

      // Updated stock availability report reflects exact post-consumption totals (1500 - 30 - 20 - 50 = 1400.000).
      const finalStock = await (await reporter.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`)).json();
      expect(finalStock.totals.consumableGrams).toBe("1400.000");

      // Unauthorized roles are denied the stock availability report.
      expect((await reception.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`)).status()).toBe(403);
      expect((await admin.get(`/api/v1/reports/inventory/stock?itemId=${itemAshwa.id}`)).status()).toBe(403);

      // Real browser check: report_reader views /reports/inventory and traces batchAshwaA with zero write buttons.
      const browserContext = await browser.newContext({ baseURL: origin, ignoreHTTPSErrors: true });
      try {
        const page = await browserContext.newPage();
        await page.goto("/sign-in");
        await page.getByLabel("Login identifier", { exact: true }).fill(fixture.accounts.report_reader);
        await page.getByLabel("Password", { exact: true }).fill(fixture.password);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(`${origin}/workspace`);

        await page.goto("/reports/inventory");
        await expect(page.getByRole("heading", { name: "Stock and traceability report" })).toBeVisible();
        await expect(page.getByRole("button", { name: /Receive Stock Batch|Block Selected Batch|Confirm actual consumption/i })).toHaveCount(0);

        await page.getByLabel("Batch ID", { exact: true }).fill(batchAshwaA.id);
        await page.getByRole("button", { name: "Trace confirmed use" }).click();
        const traceRegion = page.getByRole("region", { name: "Traceability results" });
        await expect(traceRegion.getByRole("cell", { name: /30\.000 g/ })).toBeVisible();
        await expect(traceRegion.getByRole("cell", { name: /50\.000 g/ })).toBeVisible();
      } finally {
        await browserContext.close();
      }
    });
  } finally {
    for (const context of contexts.values()) {
      await context.dispose();
    }
  }
});
