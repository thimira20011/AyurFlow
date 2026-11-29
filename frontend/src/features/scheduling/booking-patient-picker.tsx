"use client";

import { useEffect, useRef, useState } from "react";
import { Field } from "@/components/staff-field";
import { APIRequestError } from "@/lib/api-client";
import { searchBookingPatients, type BookingPatient } from "./api";
import styles from "./scheduling-workspace.module.css";

export function BookingPatientPicker({ selected, onChange, disabled, error }: {
  selected: BookingPatient | null;
  onChange: (patient: BookingPatient | null) => void;
  disabled: boolean;
  error?: string;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<BookingPatient[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "results" | "error">("idle");
  const [message, setMessage] = useState("");
  const version = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  function invalidate() {
    version.current++;
    pending.current?.abort();
  }

  useEffect(() => () => { version.current++; pending.current?.abort(); }, []);

  async function search() {
    if (disabled) return;
    invalidate();
    const current = version.current;
    const controller = new AbortController();
    pending.current = controller;
    const term = query.trim();
    setItems([]); setMessage(""); onChange(null);
    if (!term || new TextEncoder().encode(term).length > 128) {
      setState("error"); setMessage("Enter a name or patient code using no more than 128 UTF-8 bytes.");
      searchInput.current?.focus();
      return;
    }
    setState("loading");
    try {
      const patients = await searchBookingPatients(term, controller.signal);
      if (current !== version.current) return;
      setItems(patients); setState("results");
      // Focus a stable results container so keyboard users can continue to the choices.
      results.current?.focus();
    } catch (cause) {
      if (current !== version.current) return;
      setState("error");
      setMessage(cause instanceof APIRequestError && cause.status === 401
        ? "Your session ended. Sign in again to search for a patient."
        : cause instanceof APIRequestError && [403, 404].includes(cause.status)
          ? "Patient search is unavailable to your account."
          : "Patient search could not be loaded. Check your search and try again.");
    }
  }

  return <div className={styles.patientPicker} role="group" aria-label="Choose a booking patient">
    <Field id="booking-patient-search" label="Patient name or code" hint="Search, then select a patient. Changing the patient clears the plan and stage." error={error || (state === "error" ? message : undefined)}>
      {control => <input {...control} ref={searchInput} type="search" autoComplete="off" value={query} maxLength={128}
        onChange={event => { invalidate(); setQuery(event.target.value); setItems([]); setState("idle"); setMessage(""); onChange(null); }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} />}
    </Field>
    <button type="button" disabled={disabled} onClick={() => void search()}>{state === "loading" ? "Search again" : "Search patients"}</button>
    <div ref={results} tabIndex={-1} className={styles.patientResults} aria-label="Patient search results">
      <p role="status">{selected ? `Selected patient: ${selected.displayName} · ${selected.patientCode}`
        : state === "loading" ? "Searching patients…"
          : state === "results" ? items.length ? `${items.length} matching patients. Select the correct patient.` : "No matching patients. Check the name or patient code and search again."
            : "No patient selected."}</p>
      {!selected && state === "results" && items.length > 0 && <>
        <ul>{items.map(patient => <li key={patient.id}><button type="button" onClick={() => {
          invalidate(); setItems([]); setState("idle"); onChange(patient); searchInput.current?.focus();
        }}>Select {patient.displayName} · {patient.patientCode}</button></li>)}</ul>
        {items.length === 25 && <p>Showing up to 25 matches. Refine the name or use the patient code if the patient is missing.</p>}
      </>}
    </div>
  </div>;
}
