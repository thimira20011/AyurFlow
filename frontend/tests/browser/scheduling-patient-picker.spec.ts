import { expect, test, type Page } from "@playwright/test";

const patients = [
  { id: "synthetic-patient-a", displayName: "නිමාලි பெரேரா", patientCode: "AYUR-PT-00001" },
  { id: "synthetic-patient-b", displayName: "නිමාලි பெரேரா", patientCode: "AYUR-PT-00002" },
];

async function fixture(page: Page, role = "receptionist") {
  const state = { searches: [] as string[], writes: [] as Record<string, unknown>[], status: 200, items: patients, pause: false };
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/scheduling/booking-stages") return route.fulfill({ json: { items: [{ planId: "synthetic-plan", stageId: "synthetic-stage", stageLabel: "Preparatory" }], nextAfterPlanId: null } });
    if (url.pathname === "/api/v1/scheduling/therapists") return route.fulfill({ json: { items: [{ id: "therapist-1", label: "therapist.demo" }], nextAfterId: null } });
    if (url.pathname === "/api/v1/auth/session") return route.fulfill({ json: {
      staffId: "synthetic-staff", roles: [role], csrfToken: "synthetic-csrf", expiresAt: new Date(Date.now() + 120_000).toISOString(),
    } });
    if (url.pathname === "/api/v1/patients") {
      state.searches.push(url.searchParams.get("q") ?? "");
      const items = state.items;
      if (state.pause) await gate;
      await route.fulfill({ status: state.status, json: { items, error: { code: "unavailable" } } }).catch(() => {});
      return;
    }
    if (route.request().method() === "POST") {
      state.writes.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { id: "synthetic-session" } });
    }
    if (url.pathname === "/api/v1/rooms") return route.fulfill({ json: { items: [{ id: "room-1", name: "Demo room", code: "R1", active: true }] } });
    if (url.pathname === "/api/v1/availability") return route.fulfill({ json: { items: [{ id: "window-1", therapistId: "therapist-1", roomId: null, startsAt: "2026-12-01T03:30:00Z", endsAt: "2026-12-01T10:30:00Z" }] } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto("/scheduling");
  const form = page.getByRole("group", { name: "Session booking", exact: true });
  if (role === "receptionist") await expect(form.getByRole("button", { name: "Book session", exact: true })).toBeEnabled();
  return { state, release, form };
}

async function fillReferences(page: Page) {
  const form = page.getByRole("group", { name: "Session booking", exact: true });
  await form.getByLabel("Eligible plan / current stage", { exact: true }).selectOption("synthetic-stage");
  await form.getByLabel("Room", { exact: true }).selectOption("room-1");
  await form.getByLabel("Therapist", { exact: true }).selectOption("therapist-1");
  await form.getByLabel("Start · Asia/Colombo").fill("2026-12-01T10:00");
  await form.getByLabel("End · Asia/Colombo").fill("2026-12-01T11:00");
}

for (const width of [1366, 1024]) {
  test(`keyboard patient selection sends the selected ID and resets after success at ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 768 });
    const { state, form } = await fixture(page);
    const input = form.getByLabel("Patient name or code");
    await input.fill("නිමාලි");
    await input.press("Enter");
    await expect(form.getByRole("status")).toContainText("2 matching patients");
    await expect(form.getByLabel("Patient search results", { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(form.getByRole("button", { name: `Select ${patients[0].displayName} · ${patients[0].patientCode}`, exact: true })).toBeFocused();
    await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    await expect(form.getByRole("status")).toHaveText(`Selected patient: ${patients[1].displayName} · ${patients[1].patientCode}`);
    await expect(input).toBeFocused();
    await fillReferences(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: testInfo.outputPath(`booking-patient-${width}.png`), fullPage: true });
    await form.getByRole("button", { name: "Book session", exact: true }).click();
    await expect(page.getByText("Session booked.", { exact: true })).toBeVisible();
    expect(state.searches).toEqual(["නිමාලි"]);
    expect(state.writes).toEqual([{ patientId: patients[1].id, planId: "synthetic-plan", stageId: "synthetic-stage", roomId: "room-1", therapistId: "therapist-1", startsAt: "2026-12-01T04:30:00.000Z", endsAt: "2026-12-01T05:30:00.000Z" }]);
    await expect(input).toHaveValue("");
    await expect(form.getByRole("status")).toHaveText("No patient selected.");
  });
}

test("search results alone cannot submit a booking; changing the patient clears clinical references", async ({ page }) => {
  const { state, form } = await fixture(page);
  await form.getByLabel("Patient name or code").fill("AYUR-PT-00001");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await form.evaluate(group => group.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await expect(form.getByLabel("Patient name or code")).toBeFocused();
  await expect(form.getByRole("alert")).toHaveText("Search and select a patient before booking.");
  expect(state.writes).toHaveLength(0);
  await form.getByRole("button", { name: `Select ${patients[0].displayName} · ${patients[0].patientCode}`, exact: true }).click();
  await expect(form.getByLabel("Eligible plan / current stage", { exact: true })).toHaveValue("");
  await fillReferences(page);
  await form.getByLabel("Patient name or code").fill("Another patient");
  await expect(form.getByRole("status")).toHaveText("No patient selected.");
  await expect(form.getByLabel("Eligible plan / current stage", { exact: true })).toHaveValue("");
  expect(state.writes).toHaveLength(0);
});

test("an obsolete patient search cannot replace newer results or the selected patient", async ({ page }) => {
  const { state, release, form } = await fixture(page);
  state.pause = true;
  await form.getByLabel("Patient name or code").fill("Old search");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect.poll(() => state.searches.length).toBe(1);
  state.pause = false; state.items = [patients[1]];
  await form.getByLabel("Patient name or code").fill("AYUR-PT-00002");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await form.getByRole("button", { name: `Select ${patients[1].displayName} · ${patients[1].patientCode}`, exact: true }).click();
  release();
  await expect(form.getByRole("status")).toHaveText(`Selected patient: ${patients[1].displayName} · ${patients[1].patientCode}`);
  await expect(form.getByRole("button", { name: /^Select / })).toHaveCount(0);
  await fillReferences(page);
  await form.getByRole("button", { name: "Book session", exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].patientId).toBe(patients[1].id);
});

test("an expired patient search removes the protected workspace", async ({ page }) => {
  const { state, form } = await fixture(page);
  state.status = 401;
  await form.getByLabel("Patient name or code").fill("Demo");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in to continue.", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to sign-in" })).toBeVisible();
  await expect(form).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
});

for (const status of [403, 503]) {
  test(`patient search failure ${status} stays unselected and can be retried`, async ({ page }) => {
    const { state, form } = await fixture(page);
    state.status = status;
    await form.getByLabel("Patient name or code").fill("Demo");
    await form.getByRole("button", { name: "Search patients", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText(status === 403 ? "unavailable to your account" : "could not be loaded");
    await expect(form.getByRole("button", { name: /^Select / })).toHaveCount(0);
    state.status = 200;
    await form.getByRole("button", { name: "Search patients", exact: true }).click();
    await expect(form.getByRole("button", { name: /^Select / })).toHaveCount(2);
    expect(state.writes).toHaveLength(0);
  });
}

test("empty, oversized Unicode and capped searches give actionable feedback", async ({ page }) => {
  const { state, form } = await fixture(page);
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("128 UTF-8 bytes");
  await form.getByLabel("Patient name or code").fill("නි".repeat(30));
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("128 UTF-8 bytes");
  expect(state.searches).toHaveLength(0);
  state.items = [];
  await form.getByLabel("Patient name or code").fill("No match");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect(form.getByRole("status")).toContainText("No matching patients");
  state.items = Array.from({ length: 25 }, (_, i) => ({ ...patients[0], id: `synthetic-${i}`, patientCode: `AYUR-PT-${i}` }));
  await form.getByLabel("Patient name or code").fill("Demo");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await expect(form.getByText("Showing up to 25 matches. Refine the name or use the patient code if the patient is missing.")).toBeVisible();
});

test("therapist workspace does not render or call patient search", async ({ page }) => {
  const { state } = await fixture(page, "therapist");
  await expect(page.getByRole("heading", { name: "Your assigned sessions." })).toBeVisible();
  await expect(page.getByLabel("Patient name or code")).toHaveCount(0);
  expect(state.searches).toHaveLength(0);
});

test("lookup pagination offers later stage and named therapist choices without duplicate options", async ({ page }) => {
  const { state, form } = await fixture(page);
  await page.route("**/api/v1/scheduling/booking-stages?*", route => {
    const later = new URL(route.request().url()).searchParams.has("afterPlanId");
    return route.fulfill({ json: { items: later ? [{ planId: "plan-later", stageId: "stage-later", stageLabel: "Primary" }] : [{ planId: "synthetic-plan", stageId: "synthetic-stage", stageLabel: "Preparatory" }], nextAfterPlanId: later ? null : "synthetic-plan" } });
  });
  await page.route("**/api/v1/scheduling/therapists?*", route => {
    const later = new URL(route.request().url()).searchParams.has("afterId");
    return route.fulfill({ json: { items: later ? [{ id: "therapist-1", label: "therapist.demo" }, { id: "therapist-later", label: "therapist.later" }] : [{ id: "therapist-1", label: "therapist.demo" }], nextAfterId: later ? null : "therapist-1" } });
  });
  await page.getByRole("button", { name: "Refresh schedule" }).click();
  await form.getByLabel("Patient name or code").fill("Demo");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await form.getByRole("button", { name: `Select ${patients[0].displayName} · ${patients[0].patientCode}`, exact: true }).click();
  await form.getByRole("button", { name: "Load more stages" }).press("Enter");
  await form.getByRole("button", { name: "Load more therapist accounts" }).press("Enter");
  await fillReferences(page);
  await form.getByLabel("Eligible plan / current stage").selectOption("stage-later");
  await form.getByLabel("Therapist", { exact: true }).selectOption({ label: "therapist.later" });
  await expect(form.getByLabel("Therapist", { exact: true }).getByRole("option", { name: "therapist.demo", exact: true })).toHaveCount(1);
  await form.getByRole("button", { name: "Book session", exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0]).toMatchObject({ planId: "plan-later", stageId: "stage-later", therapistId: "therapist-later" });
});

test("lookup failure and no eligible stage block booking and retry performs reads only", async ({ page }) => {
  const { state, form } = await fixture(page);
  let failed = true;
  await page.route("**/api/v1/scheduling/booking-stages?*", route => route.fulfill({ status: failed ? 503 : 200, json: { items: [], nextAfterPlanId: null } }));
  await form.getByLabel("Patient name or code").fill("Demo");
  await form.getByRole("button", { name: "Search patients", exact: true }).click();
  await form.getByRole("button", { name: `Select ${patients[0].displayName} · ${patients[0].patientCode}`, exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("Booking stages could not be loaded");
  await expect(form.getByRole("button", { name: "Book session", exact: true })).toBeDisabled();
  failed = false;
  await form.getByRole("button", { name: "Retry booking stages" }).press("Enter");
  await expect(form.getByText("No eligible current stage. Ask the assigned clinician to review the plan.")).toBeVisible();
  await expect(form.getByRole("button", { name: "Book session", exact: true })).toBeDisabled();
  expect(state.writes).toHaveLength(0);
});

test("obsolete patient stage responses cannot replace newer choices", async ({ page }) => {
  const { form } = await fixture(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let paused = false;
  await page.route("**/api/v1/scheduling/booking-stages?*", async route => {
    const old = new URL(route.request().url()).searchParams.get("patientId") === patients[0].id;
    if (old) { paused = true; await gate; }
    await route.fulfill({ json: { items: [{ planId: old ? "plan-old" : "plan-new", stageId: old ? "stage-old" : "stage-new", stageLabel: "Preparatory" }], nextAfterPlanId: null } }).catch(() => {});
  });
  for (const patient of patients) {
    await form.getByLabel("Patient name or code").fill(patient.patientCode);
    await form.getByRole("button", { name: "Search patients", exact: true }).click();
    await form.getByRole("button", { name: `Select ${patient.displayName} · ${patient.patientCode}`, exact: true }).click();
    if (patient === patients[0]) await expect.poll(() => paused).toBe(true);
  }
  await form.getByLabel("Eligible plan / current stage").selectOption("stage-new");
  release();
  await expect(form.getByLabel("Eligible plan / current stage")).toHaveValue("stage-new");
  await expect(form.getByRole("option", { name: /plan-old/ })).toHaveCount(0);
});

test("changing clinic date clears a previously selected therapist", async ({ page }) => {
  const { form } = await fixture(page);
  await form.getByLabel("Therapist", { exact: true }).selectOption("therapist-1");
  const clinicDate = page.getByLabel("Clinic date");
  const nextDate = (await clinicDate.inputValue()) === "2026-12-02" ? "2026-12-03" : "2026-12-02";
  await clinicDate.fill(nextDate);
  await expect(form.getByLabel("Therapist", { exact: true })).toHaveValue("");
});
