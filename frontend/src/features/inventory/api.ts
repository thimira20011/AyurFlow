import { apiGet, apiMutation } from "@/lib/api-client";

export type EligibilityStatus = "eligible" | "blocked" | "expired" | "unknown_expiry" | "depleted";

export type BotanicalItem = {
  id: string;
  code: string;
  displayName: string;
  baseUnit: string;
  active: boolean;
  deactivatedReason?: string;
  deactivatedBy?: string;
  deactivatedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type BotanicalItemPage = {
  items: BotanicalItem[];
  nextCursor: string | null;
};

export type StockBatch = {
  id: string;
  itemId: string;
  itemCode: string;
  itemDisplayName: string;
  batchReference: string;
  receivedGrams: string;
  remainingGrams: string;
  expiresAt: string | null;
  blocked: boolean;
  blockReason: string | null;
  blockedBy?: string;
  blockedAt?: string;
  eligibility: EligibilityStatus;
  receivedBy: string;
  receivedAt: string;
};

export type BatchSummaryTotals = {
  eligibleGrams: string;
  blockedGrams: string;
  expiredGrams: string;
  unknownExpiryGrams: string;
};

export type StockBatchPage = {
  items: StockBatch[];
  summary: BatchSummaryTotals;
  clinicDate: string;
  nextCursor: string | null;
};

export function listBotanicalItems(activeOnly = false, signal?: AbortSignal): Promise<BotanicalItemPage> {
  const query = activeOnly ? "?activeOnly=true&limit=100" : "?limit=100";
  return apiGet<BotanicalItemPage>(`/inventory/items${query}`, signal);
}

export function createBotanicalItem(code: string, displayName: string): Promise<BotanicalItem> {
  return apiMutation<BotanicalItem>("/inventory/items", { code, displayName }, "POST");
}

export function deactivateBotanicalItem(itemId: string, reason: string): Promise<BotanicalItem> {
  return apiMutation<BotanicalItem>(`/inventory/items/${encodeURIComponent(itemId)}/deactivate`, { reason }, "POST");
}

export function listStockBatches(eligibleOnly = false, itemId = "", signal?: AbortSignal, cursor?: string): Promise<StockBatchPage> {
  const params = new URLSearchParams({ limit: "100" });
  if (eligibleOnly) params.set("eligibleOnly", "true");
  if (itemId) params.set("itemId", itemId);
  if (cursor) params.set("cursor", cursor);
  return apiGet<StockBatchPage>(`/inventory/batches?${params.toString()}`, signal);
}

export function receiveStockBatch(input: {
  itemId: string;
  batchReference: string;
  receivedGrams: string;
  expiresAt: string | null;
}): Promise<StockBatch> {
  return apiMutation<StockBatch>("/inventory/batches", input, "POST");
}

export function blockStockBatch(batchId: string, reason: string): Promise<StockBatch> {
  return apiMutation<StockBatch>(`/inventory/batches/${encodeURIComponent(batchId)}/block`, { reason }, "POST");
}

export type RecipeIngredient = { itemId: string; itemCode: string; itemDisplayName: string; quantityGrams: string };
export type Recipe = { id: string; code: string; displayName: string; baseYieldGrams: string; version: number; active: boolean; ingredients: RecipeIngredient[] };
export type SnapshotItem = { itemId: string; itemCode: string; itemDisplayName: string; baseQuantityGrams: string; requiredGrams: string };
export type Consumption = { batchId: string; itemId: string; quantityGrams: string; confirmedAt: string };
export type Preparation = {
  id: string; patientId: string; sessionId: string; recipeId: string; recipeVersion: number; targetYieldGrams: string;
  status: "prepared" | "consumed"; preparedBy: string; preparedAt: string; consumedBy: string | null;
  consumedAt: string | null; operationId: string | null; snapshot: SnapshotItem[]; consumptions: Consumption[];
};
export type TraceRow = {
  patientId: string; patientDisplayName: string; sessionId: string; preparationId: string; batchId: string;
  batchReference: string; quantityGrams: string; confirmedBy: string; confirmedAt: string;
};
export type TracePage = { items: TraceRow[]; nextCursor?: string | null };
export type StockReportTotals = {
  consumableGrams: string;
  blockedGrams: string;
  expiredGrams: string;
  unknownExpiryGrams: string;
};
export type StockReportItem = {
  itemId: string;
  itemCode: string;
  itemDisplayName: string;
  active: boolean;
  consumableGrams: string;
  blockedGrams: string;
  expiredGrams: string;
  unknownExpiryGrams: string;
  batchCount: number;
};
export type StockAvailabilityReport = {
  generatedAt: string;
  clinicDate: string;
  filterItemId: string | null;
  totals: StockReportTotals;
  items: StockReportItem[];
  batches: StockBatch[];
};
export type RecipeInput = { code: string; displayName: string; baseYieldGrams: string; ingredients: { itemId: string; quantityGrams: string }[]; version?: number };
export const listRecipes = () => apiGet<{ items: Recipe[] }>("/recipes");
export const createRecipe = (input: RecipeInput) => apiMutation<Recipe>("/recipes", input);
export const updateRecipe = (id: string, input: RecipeInput) => apiMutation<Recipe>(`/recipes/${encodeURIComponent(id)}`, input, "PATCH");
export function listPreparations(
  patientId: string,
  options?: { sessionId?: string; status?: "prepared" | "consumed" },
) {
  const params = new URLSearchParams({ patientId });
  if (options?.sessionId) params.set("sessionId", options.sessionId);
  if (options?.status) params.set("status", options.status);
  return apiGet<{ items: Preparation[] }>(`/preparations?${params.toString()}`);
}
export const savePreparation = (input: { patientId: string; sessionId: string; recipeId: string; targetYieldGrams: string }) => apiMutation<Preparation>("/preparations", input);
export const confirmConsumption = (id: string, input: { operationId: string; allocations: { batchId: string; quantityGrams: string }[] }) =>
  apiMutation<Preparation>(`/preparations/${encodeURIComponent(id)}/confirm-consumption`, input);
export function getStockAvailabilityReport(itemId = "", signal?: AbortSignal) {
  const query = itemId ? `?itemId=${encodeURIComponent(itemId)}` : "";
  return apiGet<StockAvailabilityReport>(`/reports/inventory/stock${query}`, signal);
}
export function traceBatch(
  id: string,
  signal?: AbortSignal,
  options?: { limit?: number; cursor?: string },
) {
  const params = new URLSearchParams();
  if (options?.limit) params.set("limit", String(options.limit));
  if (options?.cursor) params.set("cursor", options.cursor);
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiGet<TracePage>(`/reports/inventory/traceability/batches/${encodeURIComponent(id)}${query}`, signal);
}
export function tracePatient(
  id: string,
  signal?: AbortSignal,
  options?: { limit?: number; cursor?: string },
) {
  const params = new URLSearchParams();
  if (options?.limit) params.set("limit", String(options.limit));
  if (options?.cursor) params.set("cursor", options.cursor);
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiGet<TracePage>(`/reports/inventory/traceability/patients/${encodeURIComponent(id)}${query}`, signal);
}
