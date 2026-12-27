"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Notice, StatusBadge } from "@/components/staff-feedback";
import { TableRegion } from "@/components/staff-table";
import { APIRequestError } from "@/lib/api-client";
import {
  confirmConsumption, createRecipe, listPreparations, listRecipes, savePreparation,
  updateRecipe, type BotanicalItem, type Preparation, type Recipe, type RecipeInput, type StockBatch,
} from "./api";
import InventoryTrace from "./inventory-trace";
import { parseGramsToMilligrams, reconcileAllocations, scaleIngredientGrams } from "./scaling";
import styles from "./inventory-workspace.module.css";

const emptyRecipe: RecipeInput = { code: "", displayName: "", baseYieldGrams: "", ingredients: [{ itemId: "", quantityGrams: "" }] };
const emptyAllocations = () => [{ batchId: "", quantityGrams: "" }];
const colomboFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  dateStyle: "medium",
  timeStyle: "short",
});

function formatColomboDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Date unavailable";
  return colomboFormatter.format(parsed);
}

function message(error: unknown) {
  if (error instanceof APIRequestError) {
    if (error.status === 409) return "The record, allocation, or stock changed. Refresh before another action.";
    if (error.status === 422) return "Check the recipe, exact grams, patient/session link, and batch allocation totals.";
    if (error.status === 401) return "Your session ended. Sign in again.";
    if (error.status === 403 || error.status === 404) return "This record is unavailable to your account.";
  }
  return "The service could not confirm the action. Keep the same operation ID and check the preparation before retrying.";
}

export default function InventoryLiveWorkflows({ tab, items, batches, refreshBatches }: {
  tab: "batches" | "recipes" | "consumption" | "traceability"; items: BotanicalItem[]; batches: StockBatch[];
  refreshBatches: () => Promise<unknown>;
}) {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeForm, setRecipeForm] = useState<RecipeInput>(emptyRecipe);
  const [editingRecipe, setEditingRecipe] = useState("");
  const [patientID, setPatientID] = useState("");
  const [sessionID, setSessionID] = useState("");
  const [recipeID, setRecipeID] = useState("");
  const [yieldGrams, setYieldGrams] = useState("");
  const [preparations, setPreparations] = useState<Preparation[]>([]);
  const [selectedPreparation, setSelectedPreparation] = useState<Preparation | null>(null);
  const [allocationsByPrep, setAllocationsByPrep] = useState<Record<string, { batchId: string; quantityGrams: string }[]>>({});
  const [operationIDs, setOperationIDs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [isError, setIsError] = useState(false);

  const selectedPrepID = selectedPreparation?.id ?? "";
  const allocations = selectedPrepID ? (allocationsByPrep[selectedPrepID] ?? emptyAllocations()) : emptyAllocations();
  const operationID = selectedPreparation
    ? (selectedPreparation.operationId ?? operationIDs[selectedPreparation.id] ?? "")
    : "";

  function setAllocations(next: { batchId: string; quantityGrams: string }[]) {
    if (!selectedPrepID) return;
    setAllocationsByPrep(previous => ({ ...previous, [selectedPrepID]: next }));
  }

  useEffect(() => {
    if (tab !== "recipes") return;
    let mounted = true;
    listRecipes().then(result => { if (mounted) setRecipes(result.items ?? []); }, error => {
      if (mounted) { setIsError(true); setNotice(message(error)); }
    });
    return () => { mounted = false; };
  }, [tab]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setNotice("");
    try { await action(); setIsError(false); setNotice(success); }
    catch (error) { setIsError(true); setNotice(message(error)); }
    finally { setBusy(false); }
  }

  function chooseRecipe(id: string) {
    setEditingRecipe(id);
    const recipe = recipes.find(item => item.id === id);
    setRecipeForm(recipe ? { code: recipe.code, displayName: recipe.displayName, baseYieldGrams: recipe.baseYieldGrams,
      ingredients: recipe.ingredients.map(item => ({ itemId: item.itemId, quantityGrams: item.quantityGrams })), version: recipe.version } : emptyRecipe);
  }

  function submitRecipe(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (parseGramsToMilligrams(recipeForm.baseYieldGrams) === null) {
      setIsError(true);
      setNotice("Enter a positive base yield in grams with at most 3 decimal places (0.001 g).");
      return;
    }
    const seenItems = new Set<string>();
    for (const ingredient of recipeForm.ingredients) {
      if (parseGramsToMilligrams(ingredient.quantityGrams) === null) {
        setIsError(true);
        setNotice("Enter positive ingredient quantities in grams with at most 3 decimal places (0.001 g).");
        return;
      }
      if (seenItems.has(ingredient.itemId)) {
        setIsError(true);
        setNotice("Each botanical item can appear only once in a flat recipe.");
        return;
      }
      seenItems.add(ingredient.itemId);
    }
    void run(async () => {
      const recipe = editingRecipe ? await updateRecipe(editingRecipe, recipeForm) : await createRecipe(recipeForm);
      const result = await listRecipes();
      setRecipes(result.items ?? []); chooseRecipe(""); setRecipeID(recipe.id);
    }, editingRecipe ? "Recipe updated. Existing saved snapshots remain unchanged." : "Flat recipe created.");
  }

  function loadPatient(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setPreparations([]);
    setSelectedPreparation(null);
    void run(async () => { const result = await listPreparations(patientID.trim()); setPreparations(result.items ?? []); setSelectedPreparation(null); }, "Patient preparations loaded.");
  }

  function submitPreparation(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (parseGramsToMilligrams(yieldGrams) === null) {
      setIsError(true);
      setNotice("Enter a positive target yield in grams with at most 3 decimal places (0.001 g).");
      return;
    }
    void run(async () => {
      const created = await savePreparation({ patientId: patientID.trim(), sessionId: sessionID.trim(), recipeId: recipeID, targetYieldGrams: yieldGrams.trim() });
      setSelectedPreparation(created); setPreparations(previous => [created, ...previous]);
      setOperationIDs(previous => ({ ...previous, [created.id]: previous[created.id] ?? crypto.randomUUID() }));
      setAllocationsByPrep(previous => ({ ...previous, [created.id]: previous[created.id] ?? emptyAllocations() }));
    }, "Preparation saved. No stock was reserved or deducted.");
  }

  function choosePreparation(id: string) {
    const item = preparations.find(value => value.id === id) ?? null;
    setSelectedPreparation(item);
    if (item && item.status === "prepared") {
      setOperationIDs(previous => previous[item.id] ? previous : { ...previous, [item.id]: crypto.randomUUID() });
      setAllocationsByPrep(previous => previous[item.id] ? previous : { ...previous, [item.id]: emptyAllocations() });
    }
    setNotice("");
  }

  function submitConsumption(event: FormEvent) {
    event.preventDefault();
    if (busy || !selectedPreparation || selectedPreparation.status !== "prepared") return;
    const activeOperationID = operationIDs[selectedPreparation.id] ?? operationID;
    if (!activeOperationID) {
      setIsError(true);
      setNotice("Re-select the preparation to initialize a confirmation operation ID.");
      return;
    }
    const seenBatches = new Set<string>();
    for (const allocation of allocations) {
      if (parseGramsToMilligrams(allocation.quantityGrams) === null) {
        setIsError(true);
        setNotice("Enter positive batch quantities in grams with at most 3 decimal places (0.001 g).");
        return;
      }
      if (seenBatches.has(allocation.batchId)) {
        setIsError(true);
        setNotice("Select each eligible batch only once per confirmation.");
        return;
      }
      seenBatches.add(allocation.batchId);
    }
    void run(async () => {
      const confirmed = await confirmConsumption(selectedPreparation.id, { operationId: activeOperationID, allocations });
      setSelectedPreparation(confirmed);
      setPreparations(previous => previous.map(item => item.id === confirmed.id ? confirmed : item));
      setOperationIDs(previous => {
        const next = { ...previous };
        delete next[confirmed.id];
        return next;
      });
      setAllocationsByPrep(previous => {
        const next = { ...previous };
        delete next[confirmed.id];
        return next;
      });
      await refreshBatches();
    }, "Consumption confirmed. Stock and traceability were updated together.");
  }

  if (tab === "batches") return null;

  const selectedRecipe = recipes.find(recipe => recipe.id === recipeID) ?? null;
  const scaledPreview = selectedRecipe && yieldGrams.trim()
    ? selectedRecipe.ingredients.map(ingredient => ({
      ...ingredient,
      scaledGrams: scaleIngredientGrams(ingredient.quantityGrams, yieldGrams, selectedRecipe.baseYieldGrams),
    }))
    : [];
  const allocationSummary = selectedPreparation?.status === "prepared"
    ? reconcileAllocations(selectedPreparation.snapshot, allocations, batches)
    : [];

  return <div className={styles.splitGrid}>
    {notice && <div className={styles.fullWidth}><Notice tone={isError ? "error" : "success"}>{notice}</Notice></div>}
    {tab === "recipes" && <>
      <section className={styles.panel} aria-labelledby="live-recipe-title"><h2 id="live-recipe-title" className={styles.panelTitle}>Flat botanical recipes</h2>
        <p className={styles.hint}>Each ingredient links directly to an active botanical item. Saved preparation snapshots keep their original recipe quantities.</p>
        <label className={styles.label} htmlFor="live-recipe-select">Edit an existing recipe</label>
        <select id="live-recipe-select" className={styles.select} value={editingRecipe} onChange={event => chooseRecipe(event.target.value)}><option value="">New recipe</option>{recipes.map(recipe => <option key={recipe.id} value={recipe.id}>{recipe.code} · {recipe.displayName}</option>)}</select>
        <form onSubmit={submitRecipe}>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="recipe-code-live">Recipe code</label><input id="recipe-code-live" className={styles.input} value={recipeForm.code} disabled={Boolean(editingRecipe)} onChange={event => setRecipeForm({ ...recipeForm, code: event.target.value })} required /></div>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="recipe-name-live">Display name</label><input id="recipe-name-live" className={styles.input} value={recipeForm.displayName} onChange={event => setRecipeForm({ ...recipeForm, displayName: event.target.value })} required /></div>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="recipe-yield-live">Base yield · grams</label><input id="recipe-yield-live" className={styles.input} inputMode="decimal" value={recipeForm.baseYieldGrams} onChange={event => setRecipeForm({ ...recipeForm, baseYieldGrams: event.target.value })} required /></div>
          {recipeForm.ingredients.map((ingredient, index) => <div key={index} className={styles.fieldGroup}><label className={styles.label} htmlFor={`ingredient-${index}`}>Ingredient {index + 1}</label><select id={`ingredient-${index}`} className={styles.select} value={ingredient.itemId} required onChange={event => setRecipeForm({ ...recipeForm, ingredients: recipeForm.ingredients.map((item, i) => i === index ? { ...item, itemId: event.target.value } : item) })}><option value="">Choose botanical item</option>{items.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.code} · {item.displayName}</option>)}</select><label className={styles.label} htmlFor={`ingredient-grams-${index}`}>Base quantity · grams</label><input id={`ingredient-grams-${index}`} className={styles.input} inputMode="decimal" value={ingredient.quantityGrams} onChange={event => setRecipeForm({ ...recipeForm, ingredients: recipeForm.ingredients.map((item, i) => i === index ? { ...item, quantityGrams: event.target.value } : item) })} required />{recipeForm.ingredients.length > 1 && <button type="button" className={styles.secondaryBtn} onClick={() => setRecipeForm({ ...recipeForm, ingredients: recipeForm.ingredients.filter((_, i) => i !== index) })}>Remove ingredient {index + 1}</button>}</div>)}
          <div className={styles.actions}><button type="button" className={styles.secondaryBtn} onClick={() => setRecipeForm({ ...recipeForm, ingredients: [...recipeForm.ingredients, { itemId: "", quantityGrams: "" }] })}>Add ingredient</button><button className={styles.primaryBtn} disabled={busy}>{editingRecipe ? "Save recipe version" : "Create recipe"}</button></div>
        </form>
      </section>
      <section className={styles.panel} aria-labelledby="save-preparation-title"><h2 id="save-preparation-title" className={styles.panelTitle}>Save a preparation snapshot</h2><p className={styles.hint}>Saving records the scaled recipe for one patient session. It never deducts or reserves stock.</p>
        <form onSubmit={submitPreparation}>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="prep-patient">Patient ID</label><input id="prep-patient" className={styles.input} value={patientID} onChange={event => setPatientID(event.target.value)} required /></div>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="prep-session">Session ID</label><input id="prep-session" className={styles.input} value={sessionID} onChange={event => setSessionID(event.target.value)} required /></div>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="prep-recipe">Recipe</label><select id="prep-recipe" className={styles.select} value={recipeID} onChange={event => setRecipeID(event.target.value)} required><option value="">Choose recipe</option>{recipes.map(recipe => <option key={recipe.id} value={recipe.id}>{recipe.code} · {recipe.displayName}</option>)}</select></div>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="prep-yield">Target yield · grams</label><input id="prep-yield" className={styles.input} inputMode="decimal" value={yieldGrams} onChange={event => setYieldGrams(event.target.value)} required /></div>
          {selectedRecipe && scaledPreview.length > 0 && <>
            <p className={styles.hint}>Scaled preview ({selectedRecipe.baseYieldGrams} g base → {yieldGrams.trim()} g target · Round Half Up at 0.001 g):</p>
            <TableRegion label="Scaled ingredient preview">
              <table className={styles.table}>
                <thead><tr><th scope="col">Ingredient</th><th scope="col">Base</th><th scope="col">Scaled required</th></tr></thead>
                <tbody>
                  {scaledPreview.map(row => <tr key={row.itemId}>
                    <td>{row.itemCode} · {row.itemDisplayName}</td>
                    <td>{row.quantityGrams} g</td>
                    <td>{row.scaledGrams ? `${row.scaledGrams} g` : "Invalid yield"}</td>
                  </tr>)}
                </tbody>
              </table>
            </TableRegion>
          </>}
          <button className={styles.primaryBtn} disabled={busy}>Save immutable snapshot</button>
        </form>
        {selectedPreparation && <div className={styles.fieldGroup} aria-label="Saved preparation snapshot summary">
          <p className={styles.hint}>
            Saved snapshot <strong>{selectedPreparation.id}</strong>{" "}
            <StatusBadge tone={selectedPreparation.status === "consumed" ? "positive" : "neutral"}>
              {selectedPreparation.status === "prepared" ? "Prepared · No Stock Deducted" : "Consumed · Stock Deducted"}
            </StatusBadge>{" "}
            · Recipe v{selectedPreparation.recipeVersion} · Target {selectedPreparation.targetYieldGrams} g ·{" "}
            {formatColomboDateTime(selectedPreparation.preparedAt)}
          </p>
          <TableRegion label="Saved preparation snapshot">
            <table className={styles.table}>
              <thead><tr><th scope="col">Ingredient</th><th scope="col">Base</th><th scope="col">Snapshot required</th></tr></thead>
              <tbody>
                {selectedPreparation.snapshot.map(item => <tr key={item.itemId}>
                  <td>{item.itemCode} · {item.itemDisplayName}</td>
                  <td>{item.baseQuantityGrams} g</td>
                  <td>{item.requiredGrams} g</td>
                </tr>)}
              </tbody>
            </table>
          </TableRegion>
        </div>}
      </section>
    </>}
    {tab === "consumption" && <>
      <section className={styles.panel} aria-labelledby="patient-preparations-title"><h2 id="patient-preparations-title" className={styles.panelTitle}>Patient preparations</h2>
        <form onSubmit={loadPatient}><div className={styles.fieldGroup}><label className={styles.label} htmlFor="find-preparation-patient">Patient ID</label><input id="find-preparation-patient" className={styles.input} value={patientID} onChange={event => setPatientID(event.target.value)} required /></div><button className={styles.secondaryBtn} disabled={busy}>Load preparations</button></form>
        <label className={styles.label} htmlFor="live-preparation-select">Preparation</label><select id="live-preparation-select" className={styles.select} value={selectedPreparation?.id ?? ""} onChange={event => choosePreparation(event.target.value)}><option value="">Choose saved preparation</option>{preparations.map(item => <option key={item.id} value={item.id}>{item.id} · {item.status}</option>)}</select>
        {selectedPreparation && <><p className={styles.hint}>
          <StatusBadge tone={selectedPreparation.status === "consumed" ? "positive" : "neutral"}>
            {selectedPreparation.status === "prepared" ? "Prepared · No Stock Deducted" : "Consumed · Stock Deducted"}
          </StatusBadge>{" "}
          · Recipe version {selectedPreparation.recipeVersion} · Target {selectedPreparation.targetYieldGrams} g
        </p>
          <TableRegion label="Preparation snapshot"><table className={styles.table}><thead><tr><th scope="col">Snapshot ingredient</th><th scope="col">Required</th></tr></thead><tbody>{selectedPreparation.snapshot.map(item => <tr key={item.itemId}><td>{item.itemDisplayName}</td><td>{item.requiredGrams} g</td></tr>)}</tbody></table></TableRegion>
          {selectedPreparation.status === "consumed" && <>
            <Notice>Confirmed consumption is immutable. {selectedPreparation.consumptions.length} batch allocation(s) recorded{selectedPreparation.operationId ? ` · Operation ID ${selectedPreparation.operationId}` : ""}.</Notice>
            <TableRegion label="Recorded batch consumptions">
              <table className={styles.table}>
                <thead><tr><th scope="col">Batch ID</th><th scope="col">Consumed</th><th scope="col">Confirmed</th></tr></thead>
                <tbody>
                  {selectedPreparation.consumptions.map(row => <tr key={row.batchId}>
                    <td>{batches.find(b => b.id === row.batchId)?.batchReference ?? row.batchId}</td>
                    <td>{row.quantityGrams} g</td>
                    <td>{formatColomboDateTime(row.confirmedAt)}</td>
                  </tr>)}
                </tbody>
              </table>
            </TableRegion>
          </>}</>}
      </section>
      <section className={styles.panel} aria-labelledby="confirm-consumption-title"><h2 id="confirm-consumption-title" className={styles.panelTitle}>Manual batch allocation</h2><p className={styles.hint}>Choose eligible batches. Quantities for each ingredient must exactly equal its saved snapshot requirement. Keep the operation ID for a safe retry.</p>
        {selectedPreparation?.status === "prepared" ? <form onSubmit={submitConsumption}>
          <div className={styles.fieldGroup}><label className={styles.label} htmlFor="consumption-operation">Operation ID</label><input id="consumption-operation" className={styles.input} value={operationID} readOnly /><p className={styles.hint}>This ID stays fixed for the current confirmation attempt so retrying after a network interruption never deducts stock twice.</p></div>
          {allocationSummary.length > 0 && <TableRegion label="Allocation reconciliation">
            <table className={styles.table}>
              <thead><tr><th scope="col">Ingredient</th><th scope="col">Allocated / Required</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {allocationSummary.map(row => <tr key={row.itemId}>
                  <td>{row.itemDisplayName}</td>
                  <td>{row.allocatedGrams} g / {row.requiredGrams} g</td>
                  <td>{row.status === "matched" ? "Matched" : row.status === "under" ? `${row.deltaGrams} g remaining` : `${row.deltaGrams} g over`}</td>
                </tr>)}
              </tbody>
            </table>
          </TableRegion>}
          {allocations.map((allocation, index) => <div className={styles.fieldGroup} key={index}><label className={styles.label} htmlFor={`allocation-batch-${index}`}>Eligible batch {index + 1}</label><select id={`allocation-batch-${index}`} className={styles.select} value={allocation.batchId} required onChange={event => setAllocations(allocations.map((item, i) => i === index ? { ...item, batchId: event.target.value } : item))}><option value="">Choose batch</option>{batches.filter(batch => batch.eligibility === "eligible").map(batch => <option key={batch.id} value={batch.id}>{batch.batchReference} · {batch.itemDisplayName} · {batch.remainingGrams} g</option>)}</select><label className={styles.label} htmlFor={`allocation-grams-${index}`}>Quantity · grams</label><input id={`allocation-grams-${index}`} className={styles.input} inputMode="decimal" value={allocation.quantityGrams} required onChange={event => setAllocations(allocations.map((item, i) => i === index ? { ...item, quantityGrams: event.target.value } : item))} />{allocations.length > 1 && <button type="button" className={styles.secondaryBtn} onClick={() => setAllocations(allocations.filter((_, i) => i !== index))}>Remove batch {index + 1}</button>}</div>)}
          <div className={styles.actions}><button type="button" className={styles.secondaryBtn} onClick={() => setAllocations([...allocations, { batchId: "", quantityGrams: "" }])}>Add batch</button><button className={styles.primaryBtn} disabled={busy}>Confirm actual consumption</button></div>
        </form> : <p className={styles.hint}>Select a prepared record to confirm consumption.</p>}
      </section>
    </>}
    {tab === "traceability" && <InventoryTrace />}
  </div>;
}
