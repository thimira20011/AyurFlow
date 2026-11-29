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
  await form.getByLabel("Plan ID", { exact: true }).fill("synthetic-plan");
  await form.getByLabel("Stage ID", { exact: true }).fill("synthetic-stage");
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
  await fillReferences(page);
  await form.getByRole("button", { name: "Book session", exact: true }).click();
  await expect(form.getByLabel("Patient name or code")).toBeFocused();
  await expect(form.getByRole("alert")).toHaveText("Search and select a patient before booking.");
  expect(state.writes).toHaveLength(0);
  await form.getByRole("button", { name: `Select ${patients[0].displayName} · ${patients[0].patientCode}`, exact: true }).click();
  await expect(form.getByLabel("Plan ID", { exact: true })).toHaveValue("");
  await expect(form.getByLabel("Stage ID", { exact: true })).toHaveValue("");
  await fillReferences(page);
  await form.getByLabel("Patient name or code").fill("Another patient");
  await expect(form.getByRole("status")).toHaveText("No patient selected.");
  await expect(form.getByLabel("Plan ID", { exact: true })).toHaveValue("");
  await expect(form.getByLabel("Stage ID", { exact: true })).toHaveValue("");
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
