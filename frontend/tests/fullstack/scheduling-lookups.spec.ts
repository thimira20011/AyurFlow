import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";

const origin = "https://localhost:3443";

async function post(api: APIRequestContext, path: string, status: number, data?: object) {
  const auth = await api.get("/api/v1/auth/session");
  expect(auth.status()).toBe(200);
  const { csrfToken } = await auth.json();
  const response = await api.post(`/api/v1${path}`, { headers: { Origin: origin, "X-CSRF-Token": csrfToken }, data });
  expect(response.status(), path).toBe(status);
  return response.json();
}

test("SCH-05: reception books through real patient, current-stage and therapist selectors", async ({ browser, playwright }) => {
  const fixture = JSON.parse(readFileSync("../.cache/auth-e2e/fixture.json", "utf8")) as { accounts: Record<string, string>; password: string; prefix: string };
  const receptionBrowser = await browser.newContext({ baseURL: origin, ignoreHTTPSErrors: true });
  const reception = receptionBrowser.request;
  const others: APIRequestContext[] = [];
  async function login(role: string) {
    const api = role === "receptionist" ? reception : await playwright.request.newContext({ baseURL: origin, ignoreHTTPSErrors: true });
    if (api !== reception) others.push(api);
    const response = await api.post("/api/v1/auth/login", { headers: { Origin: origin }, data: { loginIdentifier: fixture.accounts[role], password: fixture.password } });
    expect(response.status()).toBe(200);
    return { api, id: (await response.json()).staffId as string };
  }
  try {
    await login("receptionist");
    const admin = await login("administrator"), clinician = await login("clinician"), therapist = await login("therapist");
    const patient = await post(reception, "/patients", 201, { displayName: `Synthetic selector patient ${fixture.prefix}`, birthDate: "1990-01-01", gender: "UNDISCLOSED", phone: "+94770000991" });
    await post(admin.api, `/patients/${patient.id}/clinical-assignments`, 201, { clinicianId: clinician.id });
    const draft = await post(clinician.api, `/patients/${patient.id}/consultations`, 201, { draftText: "Synthetic private selector assessment" });
    await post(clinician.api, `/consultations/${draft.id}/sign`, 200, { version: draft.version });
    const plan = await post(clinician.api, `/patients/${patient.id}/plans`, 201, { sourceConsultationId: draft.id });
    const detailResponse = await clinician.api.get(`/api/v1/plans/${plan.id}`);
    expect(detailResponse.status()).toBe(200);
    const stage = (await detailResponse.json()).stages.find((item: { ordinal: number }) => item.ordinal === 1);
    const started = await post(clinician.api, `/plans/${plan.id}/start`, 200, { version: plan.version });
    await post(clinician.api, `/plans/${plan.id}/stages/${stage.id}/approve`, 200, { version: started.version, confirmedChecks: stage.requiredChecks });
    expect((await reception.get(`/api/v1/plans/${plan.id}`)).status()).toBe(404);
    expect((await admin.api.get(`/api/v1/scheduling/booking-stages?patientId=${patient.id}`)).status()).toBe(404);
    // Use a separate future day from QA-03's tomorrow fixture so its retained
    // therapist history cannot turn this selector test into an overlap test.
    const day = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
    const room = await post(reception, "/rooms", 201, { code: `LOOKUP-${fixture.prefix}`, name: "Synthetic selector room" });
    const startsAt = new Date(`${day}T10:00:00+05:30`).toISOString();
    const endsAt = new Date(`${day}T12:00:00+05:30`).toISOString();
    await post(reception, "/availability", 201, { roomId: room.id, startsAt, endsAt });
    await post(reception, "/availability", 201, { therapistId: therapist.id, startsAt, endsAt });
    const page = await receptionBrowser.newPage();
    await page.goto("/scheduling");
    await page.getByLabel("Clinic date").fill(day);
    const form = page.getByRole("group", { name: "Session booking", exact: true });
    await form.getByLabel("Patient name or code").fill(patient.patientCode);
    await form.getByRole("button", { name: "Search patients", exact: true }).click();
    await form.getByRole("button", { name: `Select ${patient.displayName} · ${patient.patientCode}`, exact: true }).click();
    await expect(form.getByLabel("Plan ID", { exact: true })).toHaveCount(0);
    await expect(form.getByLabel("Stage ID", { exact: true })).toHaveCount(0);
    await form.getByLabel("Eligible plan / current stage").selectOption(stage.id);
    await form.getByLabel("Room", { exact: true }).selectOption(room.id);
    await form.getByLabel("Therapist", { exact: true }).selectOption({ label: fixture.accounts.therapist });
    await form.getByLabel("Start · Asia/Colombo").fill(`${day}T10:00`);
    await form.getByLabel("End · Asia/Colombo").fill(`${day}T11:00`);
    await form.getByRole("button", { name: "Book session", exact: true }).click();
    await expect(page.getByText("Session booked.", { exact: true })).toBeVisible();
    const response = await reception.get(`/api/v1/sessions?${new URLSearchParams({ start: startsAt, end: endsAt })}`);
    expect(response.status()).toBe(200);
    const saved = (await response.json()).items.filter((item: { patientId: string }) => item.patientId === patient.id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ planId: plan.id, stageId: stage.id, therapistId: therapist.id, roomId: room.id, status: "booked" });
    expect(saved[0].observations).toBeNull();
  } finally {
    await receptionBrowser.close();
    await Promise.all(others.map(api => api.dispose()));
  }
});
