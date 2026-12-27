"use client";

import { useState } from "react";
import { apiMutation, APIRequestError } from "@/lib/api-client";
import { validPatientId } from "./validation";
import styles from "@/components/staff-surfaces.module.css";

export default function AssignmentWorkspace() {
  const [patientId, setPatientId] = useState("");
  const [clinicianId, setClinicianId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function change(action: "grant" | "revoke") {
    if (busy) return;
    if (!validPatientId(patientId) || !validPatientId(clinicianId)) {
      setError("Enter valid patient and clinician UUIDs from the authorized handoff.");
      return;
    }
    setBusy(true);
    setConfirmingRevoke(false);
    setNotice("");
    setError("");
    const resource = `/patients/${encodeURIComponent(patientId)}/clinical-assignments`;
    try {
      if (action === "grant") {
        await apiMutation<{ id: string }>(resource, { clinicianId });
        setNotice("Clinician assignment granted.");
      } else {
        await apiMutation<void>(`${resource}/${encodeURIComponent(clinicianId)}`, undefined, "DELETE");
        setNotice("Clinician assignment revoked. New clinical requests are denied.");
      }
    } catch (failure) {
      if (failure instanceof APIRequestError) {
        if (failure.status === 409) setError("This clinician already has an active assignment.");
        else if (failure.status === 404) setError("Patient, clinician, or active assignment was not found.");
        else if (failure.status === 403) setError("Only an administrator may manage other clinicians' assignments.");
        else if (failure.status === 401) setError("Your session ended. Sign in again.");
        else setError("The outcome could not be confirmed. Check the assignment before retrying.");
      } else setError("The outcome could not be confirmed. Check the assignment before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={`${styles.page} ${styles.card}`} aria-labelledby="assignment-title">
    <p className={styles.eyebrow}>ADMINISTRATION / CLINICAL ASSIGNMENTS</p>
    <h1 id="assignment-title" className="text-3xl font-serif text-[#21483a]">Clinician assignments</h1>
    <p>Grant access only after an authorized patient handoff. Assignment permits a clinician to read and edit that patient’s consultations. Administrators cannot read clinical notes through this page.</p>
    <form onSubmit={event => { event.preventDefault(); void change("grant"); }} className="grid gap-4">
      <label className={styles.field}>Patient internal UUID
        <input className={styles.input} value={patientId} onChange={event => { setPatientId(event.target.value.trim()); setConfirmingRevoke(false); }} autoComplete="off" required disabled={busy} />
      </label>
      <label className={styles.field}>Clinician staff UUID
        <input className={styles.input} value={clinicianId} onChange={event => { setClinicianId(event.target.value.trim()); setConfirmingRevoke(false); }} autoComplete="off" required disabled={busy} />
      </label>
      <div className="flex flex-wrap gap-3">
        <button className={styles.button} disabled={busy}>Grant assignment</button>
        {!confirmingRevoke && <button type="button" className={styles.secondary} aria-disabled={busy} disabled={busy} onClick={() => setConfirmingRevoke(true)}>Revoke assignment</button>}
      </div>
      {confirmingRevoke && <div role="group" aria-label="Confirm revoking assignment" className="flex flex-wrap items-center gap-3">
        <span>Revoke this clinician&apos;s patient access now?</span>
        <button type="button" className={styles.button} disabled={busy} onClick={() => { void change("revoke"); }}>Confirm revoke</button>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => setConfirmingRevoke(false)}>Cancel</button>
      </div>}
    </form>
    {notice && <p role="status" className={styles.success}>{notice}</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
