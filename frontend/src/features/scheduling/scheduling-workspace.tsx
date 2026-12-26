"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Notice, StatusBadge } from "@/components/staff-feedback";
import { Field } from "@/components/staff-field";
import { useStaffSession } from "@/features/administration/session";
import { APIRequestError } from "@/lib/api-client";
import {
  addAvailability, bookSession, cancelSession, changeAvailability, completeSession, createRoom, listAvailability,
  listRooms, listSessions, rescheduleSession, startSession,
  type Availability, type Booking, type BookingPatient, type Room, type Session,
} from "./api";
import { BookingPatientPicker } from "./booking-patient-picker";
import { useBookingLookup, type BookingStage, type TherapistLabel } from "./booking-lookups";
import styles from "./scheduling-workspace.module.css";

const clinicZone = "Asia/Colombo";
const dateParts = new Intl.DateTimeFormat("en-GB", { timeZone: clinicZone, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: clinicZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function clinicDate(date: Date) {
  const parts = Object.fromEntries(dateParts.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function clinicInput(instant: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: clinicZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const values = Object.fromEntries(parts.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function formatTime(instant: string) {
  const parsed = new Date(instant);
  return Number.isNaN(parsed.getTime()) ? "Invalid time" : timeFormat.format(parsed);
}

function toUTC(value: string) {
  const trimmed = value.trim();
  const suffix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed) ? ":00+05:30" : "+05:30";
  const parsed = new Date(`${trimmed}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

function errorText(error: unknown) {
  if (error instanceof APIRequestError) {
    if (error.status === 409) return "The slot or clinical clearance changed. Reload the schedule and choose another time.";
    if (error.status === 401) return "Your session ended. Sign in again.";
    if (error.status === 403 || error.status === 404) return "This scheduling record is unavailable to your account.";
    if (error.status === 422) return "Check the required fields and the availability window.";
  }
  return "The scheduling service could not confirm this action. Reload before retrying.";
}

const emptyBooking = { patientId: "", planId: "", stageId: "", roomId: "", therapistId: "", startsAt: "", endsAt: "" };
const windowError = "Enter an end time after the start time.";
const sessionLabels = { booked: "Booked", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" };

function ScheduleState({ kind, message, unconfirmed, onRetry, onChooseDate, busy }: {
  kind: "loading" | "error" | "empty"; message?: string; unconfirmed: boolean;
  onRetry: () => void; onChooseDate: () => void; busy: boolean;
}) {
  return <div className={styles.scheduleState} role={kind === "error" ? "alert" : "status"}>
    <h3>{kind === "loading" ? "Loading this date’s schedule…" : kind === "error" ? "We couldn’t load this date" : "No sessions yet"}</h3>
    <p>{kind === "loading" ? "Checking recorded room and therapist availability for the selected clinic date." : kind === "error" ? message : "There are no booked sessions for this date. Choose a room and therapist within their recorded availability."}</p>
    <p className={styles.stateHint}>{unconfirmed ? "The action may have completed. Reload before trying again." : kind === "empty" ? "An empty schedule does not mean every resource is available." : "Previous slots are hidden until this date is ready."}</p>
    <button type="button" className={kind === "empty" ? styles.secondaryStateAction : undefined} disabled={busy || kind === "loading"} onClick={kind === "empty" ? onChooseDate : onRetry}>{kind === "loading" ? "Loading schedule…" : kind === "error" ? "Retry loading schedule" : "Choose another date"}</button>
  </div>;
}

export default function SchedulingWorkspace() {
  const { session } = useStaffSession();
  const receptionist = session?.roles.includes("receptionist") ?? false;
  const therapist = session?.roles.includes("therapist") ?? false;
  const [date, setDate] = useState(() => clinicDate(new Date()));
  const [rooms, setRooms] = useState<Room[]>([]);
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const requestVersion = useRef(0);
  const pendingLoad = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [roomName, setRoomName] = useState("");
  const [resourceType, setResourceType] = useState<"room" | "therapist">("room");
  const [resourceID, setResourceID] = useState("");
  const [availableStart, setAvailableStart] = useState("");
  const [availableEnd, setAvailableEnd] = useState("");
  const [editingAvailability, setEditingAvailability] = useState<Availability | null>(null);
  const [booking, setBooking] = useState(emptyBooking);
  const [selectedPatient, setSelectedPatient] = useState<BookingPatient | null>(null);
  const [patientError, setPatientError] = useState("");
  const [patientPickerVersion, setPatientPickerVersion] = useState(0);
  const [editing, setEditing] = useState<Session | null>(null);
  const [completingSession, setCompletingSession] = useState<Session | null>(null);
  const [observations, setObservations] = useState("");
  const [cancelReasons, setCancelReasons] = useState<Record<string, string>>({});
  const [invalidBookingWindow, setInvalidBookingWindow] = useState(false);
  const [invalidAvailabilityWindow, setInvalidAvailabilityWindow] = useState(false);
  const [lookupRevision, setLookupRevision] = useState(0);

  const ready = !loading && !loadError && loadedDate === date;
  const blocked = busy || !ready;
  const stageOptions = useBookingLookup<BookingStage>(receptionist && ready && selectedPatient && !editing
    ? `/scheduling/booking-stages?patientId=${encodeURIComponent(selectedPatient.id)}` : "", "nextAfterPlanId", lookupRevision);
  const therapistOptions = useBookingLookup<TherapistLabel>(receptionist && ready
    ? `/scheduling/therapists?${new URLSearchParams({ start: new Date(`${date}T00:00:00+05:30`).toISOString(), end: new Date(Date.parse(`${date}T00:00:00+05:30`) + 86_400_000).toISOString() })}` : "", "nextAfterId", lookupRevision);
  const selectedStage = stageOptions.items.find(item => item.planId === booking.planId && item.stageId === booking.stageId);
  const bookingOptionsReady = therapistOptions.ready && (Boolean(editing) || (stageOptions.ready && Boolean(selectedStage)))
    && Boolean(booking.therapistId) && (Boolean(editing) || therapistOptions.items.some(item => item.id === booking.therapistId));

  const load = useCallback(async () => {
    if (!mounted.current) return false;
    const current = ++requestVersion.current;
    pendingLoad.current?.abort();
    const controller = new AbortController();
    pendingLoad.current = controller;
    setLoading(true); setLoadError("");
    setLookupRevision(value => value + 1);
    const start = new Date(`${date}T00:00:00+05:30`);
    if (!date || Number.isNaN(start.getTime())) {
      setLoadError("Choose a valid clinic date, then retry loading the schedule.");
      setLoading(false);
      return false;
    }
    try {
      const windowStart = start.toISOString();
      const windowEnd = new Date(start.getTime() + 86_400_000).toISOString();
      const [roomResult, availabilityResult, sessionResult] = await Promise.all([
        listRooms(controller.signal), listAvailability(windowStart, windowEnd, controller.signal), listSessions(windowStart, windowEnd, controller.signal),
      ]);
      if (current !== requestVersion.current) return false;
      setRooms(roomResult.items ?? []);
      setAvailability(availabilityResult.items ?? []);
      setSessions(sessionResult.items ?? []);
      setLoadedDate(date); setUnconfirmed(false); setNotice("");
      return true;
    } catch (error) {
      if (current !== requestVersion.current) return false;
      setLoadError(error instanceof APIRequestError && error.status < 500 ? errorText(error) : "Your selections are kept. Refresh the schedule before checking room and therapist availability.");
      return false;
    } finally { if (current === requestVersion.current) setLoading(false); }
  }, [date]);

  const cancelLoad = useCallback(() => {
    requestVersion.current++; pendingLoad.current?.abort();
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    Promise.resolve().then(() => { if (active) void load(); });
    return () => { active = false; mounted.current = false; cancelLoad(); };
  }, [load, cancelLoad]);

  function chooseDate(value: string) {
    cancelLoad();
    setBooking(current => ({ ...current, therapistId: "" }));
    setLoading(true); setLoadError(""); setNotice(""); setDate(value);
  }

  async function perform(action: () => Promise<unknown>, success: string) {
    if (blocked) return false;
    setBusy(true); setNotice("");
    try {
      await action();
      if (await load()) { setNoticeError(false); setNotice(success); return true; }
      setUnconfirmed(true);
      setNoticeError(true); setNotice("The action may have completed, but the updated schedule could not be loaded. Reload before trying again.");
      return false;
    } catch (error) {
      setNoticeError(true); setNotice(errorText(error));
      if (error instanceof APIRequestError && error.status === 409) setBooking(current => ({ ...current, planId: editing ? current.planId : "", stageId: editing ? current.stageId : "", therapistId: "" }));
      if (!(error instanceof APIRequestError) || error.status >= 500 || error.status === 409) {
        setLoadedDate(null); setLoadError("Reload the schedule before making another change.");
        setUnconfirmed(!(error instanceof APIRequestError) || error.status >= 500);
      }
      return false;
    }
    finally { setBusy(false); }
  }

  function makeWindow(start: string, end: string) {
    const startsAt = toUTC(start), endsAt = toUTC(end);
    if (!startsAt || !endsAt || new Date(endsAt) <= new Date(startsAt)) return null;
    return { startsAt, endsAt };
  }

  function submitRoom(event: FormEvent) {
    event.preventDefault();
    void (async () => {
      if (await perform(() => createRoom(roomCode, roomName), "Room added.")) {
        setRoomCode(""); setRoomName("");
      }
    })();
  }

  function submitAvailability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const window = makeWindow(availableStart, availableEnd);
    if (!window) {
      setInvalidAvailabilityWindow(true);
      event.currentTarget.querySelector<HTMLInputElement>("#availability-end")?.focus();
      return;
    }
    setInvalidAvailabilityWindow(false);
    if (editingAvailability) {
      void (async () => {
        if (await perform(() => changeAvailability(editingAvailability.id, window.startsAt, window.endsAt), "Availability changed.")) {
          setEditingAvailability(null); setAvailableStart(""); setAvailableEnd("");
        }
      })();
    } else {
      void (async () => {
        if (await perform(() => addAvailability({ roomId: resourceType === "room" ? resourceID : null,
          therapistId: resourceType === "therapist" ? resourceID : null, ...window }), "Availability recorded.")) {
          setAvailableStart(""); setAvailableEnd("");
        }
      })();
    }
  }

  function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    if (!editing && (!selectedPatient || booking.patientId !== selectedPatient.id)) {
      setPatientError("Search and select a patient before booking.");
      event.currentTarget.querySelector<HTMLInputElement>("#booking-patient-search")?.focus();
      return;
    }
    const window = makeWindow(booking.startsAt, booking.endsAt);
    if (!window) {
      setInvalidBookingWindow(true);
      event.currentTarget.querySelector<HTMLInputElement>("#booking-end")?.focus();
      return;
    }
    setInvalidBookingWindow(false);
    if (!bookingOptionsReady) {
      setNoticeError(true); setNotice("Load and select eligible booking options before saving.");
      return;
    }
    if (editing) {
      void (async () => {
        if (await perform(() => rescheduleSession(editing.id, { roomId: booking.roomId, therapistId: booking.therapistId,
          version: editing.version, ...window }), "Booking moved.")) { setEditing(null); setBooking(emptyBooking); }
      })();
    } else {
      const input: Booking = { ...booking, ...window };
      void (async () => { if (await perform(() => bookSession(input), "Session booked.")) {
        setBooking(emptyBooking); setSelectedPatient(null); setPatientPickerVersion(value => value + 1);
      } })();
    }
  }

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><p className={styles.kicker}>ROOMS & THERAPY</p><h1>{receptionist ? "A considered schedule." : therapist ? "Your assigned sessions." : "Assigned patient sessions."}</h1>
        <p>{receptionist ? "Book only within recorded room and therapist availability. Clinical clearance is rechecked at session start." : therapist ? "Review your assigned sessions and record delivery after clinical clearance." : "Review therapy sessions and delivery observations for your assigned patients."}</p></div>
      {receptionist && <Link className={styles.linkButton} href="/patients">Find a patient</Link>}
    </header>
    <div className={styles.toolbar}><label htmlFor="schedule-date">Clinic date</label><input ref={dateInput} id="schedule-date" type="date" value={date} onChange={event => chooseDate(event.target.value)} disabled={busy} />
      <button type="button" onClick={() => void load()} disabled={busy || loading}>Refresh schedule</button><span>Asia/Colombo</span></div>
    {notice && <Notice tone={noticeError ? "error" : "success"}>{notice}</Notice>}
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="sessions-title" aria-busy={loading}><div className={styles.panelHead}><h2 id="sessions-title">{receptionist ? "Booked sessions" : therapist ? "My sessions" : "Patient sessions"}</h2><span>{ready ? `${sessions.length} shown` : loading ? "Loading…" : "Not refreshed"}</span></div>
        {!ready || sessions.length === 0 ? <ScheduleState kind={loading ? "loading" : loadError ? "error" : "empty"} message={loadError} unconfirmed={unconfirmed} busy={busy} onRetry={() => void load()} onChooseDate={() => dateInput.current?.focus()} /> : <ul className={styles.sessionList}>{sessions.map(item =>
          <li key={item.id}><div className={styles.sessionTop}><strong>{formatTime(item.startsAt)} – {formatTime(item.endsAt)}</strong><StatusBadge tone={item.status === "completed" ? "positive" : item.status === "cancelled" ? "negative" : "neutral"}>{sessionLabels[item.status]}</StatusBadge></div>
            <p>Patient {item.patientId}</p><p>Room {rooms.find(room => room.id === item.roomId)?.name ?? item.roomId}</p>
            {receptionist && <p>Therapist account {therapistOptions.items.find(account => account.id === item.therapistId)?.label ?? item.therapistId}</p>}
            {item.observations && <p className={styles.observation}>Delivery observation: {item.observations}</p>}
            {item.cancellationReason && <p>Cancellation reason: {item.cancellationReason}</p>}
            <div className={styles.actions}>
              {receptionist && item.status === "booked" && <button type="button" disabled={busy} onClick={() => { setInvalidBookingWindow(false); setSelectedPatient(null); setPatientError(""); setEditing(item); setBooking({ patientId: item.patientId, planId: item.planId, stageId: item.stageId, roomId: item.roomId, therapistId: item.therapistId, startsAt: clinicInput(item.startsAt), endsAt: clinicInput(item.endsAt) }); }}>Reschedule</button>}
              {therapist && item.status === "booked" && <button type="button" disabled={busy} onClick={() => void perform(() => startSession(item.id), "Session started.")}>Start session</button>}
              {therapist && item.status === "in_progress" && <button type="button" disabled={busy} onClick={() => { setCompletingSession(item); setObservations(""); }}>Record completion</button>}
            </div>
            {receptionist && item.status === "booked" && <form className={styles.inlineForm} onSubmit={event => { event.preventDefault(); const reasonText = cancelReasons[item.id] ?? ""; void (async () => { if (await perform(() => cancelSession(item.id, reasonText), "Booking cancelled.")) { setCancelReasons(prev => { const next = { ...prev }; delete next[item.id]; return next; }); } })(); }}><label htmlFor={`cancel-${item.id}`}>Cancellation reason</label><input id={`cancel-${item.id}`} value={cancelReasons[item.id] ?? ""} onChange={event => setCancelReasons(prev => ({ ...prev, [item.id]: event.target.value }))} required maxLength={1000} /><button disabled={busy}>Cancel booking</button></form>}
            {therapist && completingSession?.id === item.id && item.status === "in_progress" && <form className={styles.inlineForm} onSubmit={event => { event.preventDefault(); void (async () => { if (await perform(() => completeSession(item.id, observations), "Delivery recorded.")) { setCompletingSession(null); setObservations(""); } })(); }}><label htmlFor={`observations-${item.id}`}>Delivery observations</label><textarea id={`observations-${item.id}`} value={observations} onChange={event => setObservations(event.target.value)} required maxLength={8000} rows={3} /><button disabled={busy}>Complete session</button></form>}
          </li>)}</ul>}
      </section>
      <aside className={styles.side}>
        <section className={styles.panel} aria-labelledby="availability-title"><h2 id="availability-title">Availability</h2>
          <p>Recorded windows for the selected clinic date. A booking needs both room and therapist coverage.</p>
          {!ready ? <p>{loading ? "Checking availability…" : "Availability is unavailable until this date is refreshed."}</p> : availability.length ? <ul className={styles.simpleList}>{availability.map(item => <li key={item.id}><strong>{item.roomId ? rooms.find(room => room.id === item.roomId)?.name ?? "Room" : "Therapist account"}</strong><span>{item.therapistId ? therapistOptions.items.find(account => account.id === item.therapistId)?.label ?? item.therapistId : item.roomId}</span><span>{formatTime(item.startsAt)} – {formatTime(item.endsAt)}</span>{receptionist && <button type="button" disabled={busy} onClick={() => { setInvalidAvailabilityWindow(false); setEditingAvailability(item); setResourceType(item.roomId ? "room" : "therapist"); setResourceID(item.roomId ?? item.therapistId ?? ""); setAvailableStart(clinicInput(item.startsAt)); setAvailableEnd(clinicInput(item.endsAt)); }}>Change window</button>}</li>)}</ul> : <p>No availability windows are recorded.</p>}
        </section>
        {receptionist && <><section className={styles.panel} aria-labelledby="booking-title"><h2 id="booking-title">{editing?.status === "booked" ? "Reschedule session" : "Book a session"}</h2><p>Choose the patient&apos;s eligible current stage and a therapist account. Availability and clearance are checked again when booking.</p>
          <form className={styles.form} onSubmit={submitBooking}>
            <fieldset className={styles.formFields} disabled={blocked} aria-label="Session booking">
            {editing ? <Field label="Patient ID">{control => <input {...control} value={booking.patientId} disabled />}</Field>
              : <BookingPatientPicker key={patientPickerVersion} selected={selectedPatient} disabled={blocked} error={patientError || undefined} onChange={patient => {
                setSelectedPatient(patient); setPatientError("");
                setBooking(current => ({ ...current, patientId: patient?.id ?? "", planId: "", stageId: "" }));
              }} />}
            {editing ? (["planId", "stageId"] as const).map(key =>
              <Field key={key} label={key === "planId" ? "Plan ID" : "Stage ID"}>
                {control => <input {...control} value={booking[key]} onChange={event => setBooking({ ...booking, [key]: event.target.value })} required disabled={Boolean(editing)} />}
              </Field>
            ) : <>
              <Field label="Eligible plan / current stage" hint="Choose the approved current stage. Plan references distinguish multiple eligible plans.">
                {control => <select {...control} value={selectedStage?.stageId ?? ""} required disabled={!stageOptions.ready} onChange={event => {
                  const stage = stageOptions.items.find(item => item.stageId === event.target.value);
                  setBooking(current => ({ ...current, planId: stage?.planId ?? "", stageId: stage?.stageId ?? "" }));
                }}><option value="">{!selectedPatient ? "Select a patient first" : stageOptions.loading ? "Loading eligible stages…" : "Choose an eligible stage"}</option>
                  {stageOptions.items.map(item => <option key={item.stageId} value={item.stageId}>{item.stageLabel} · plan {item.planId}</option>)}
                </select>}
              </Field>
              {selectedPatient && !stageOptions.loading && !stageOptions.error && stageOptions.ready && !stageOptions.items.length && <p role="status">No eligible current stage. Ask the assigned clinician to review the plan.</p>}
              {stageOptions.error && <div role="alert">Booking stages could not be loaded. <button type="button" onClick={stageOptions.retry}>Retry booking stages</button></div>}
              {stageOptions.next && <button type="button" disabled={stageOptions.loading} onClick={stageOptions.more}>Load more stages</button>}
            </>}
            <Field label="Room">
              {control => <select {...control} value={booking.roomId} onChange={event => setBooking({ ...booking, roomId: event.target.value })} required>
                <option value="">Choose a room</option>
                {rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select>}
            </Field>
            <Field label="Therapist">
              {control => <select {...control} value={booking.therapistId} onChange={event => setBooking({ ...booking, therapistId: event.target.value })} required>
                <option value="">{therapistOptions.loading ? "Loading therapist accounts…" : "Choose a therapist account"}</option>
                {editing && booking.therapistId && !therapistOptions.items.some(item => item.id === booking.therapistId) && <option value={booking.therapistId}>Existing therapist · {booking.therapistId}</option>}
                {therapistOptions.items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>}
            </Field>
            {therapistOptions.error && <div role="alert">Therapist accounts could not be loaded. <button type="button" onClick={therapistOptions.retry}>Retry therapist accounts</button></div>}
            {therapistOptions.ready && !therapistOptions.items.length && <p role="status">No therapist accounts have recorded availability for this date.</p>}
            {therapistOptions.next && <button type="button" disabled={therapistOptions.loading} onClick={therapistOptions.more}>Load more therapist accounts</button>}
            <Field label="Start · Asia/Colombo">
              {control => <input {...control} type="datetime-local" value={booking.startsAt} onChange={event => { setBooking({ ...booking, startsAt: event.target.value }); setInvalidBookingWindow(false); }} required />}
            </Field>
            <Field id="booking-end" label="End · Asia/Colombo" error={invalidBookingWindow ? windowError : undefined}>
              {control => <input {...control} type="datetime-local" value={booking.endsAt} onChange={event => { setBooking({ ...booking, endsAt: event.target.value }); setInvalidBookingWindow(false); }} required />}
            </Field>
            <div className={styles.actions}><button disabled={blocked || !therapistOptions.ready || (!editing && Boolean(selectedPatient) && (!stageOptions.ready || !stageOptions.items.length))}>{busy ? "Saving…" : !ready ? "Load availability first" : editing?.status === "booked" ? "Save new slot" : "Book session"}</button>{editing?.status === "booked" && <button type="button" onClick={() => { setInvalidBookingWindow(false); setSelectedPatient(null); setPatientError(""); setEditing(null); setBooking(emptyBooking); }}>Discard changes</button>}</div>
            </fieldset>
          </form></section>
          <details className={styles.panel} open={editingAvailability !== null || undefined}><summary>Manage rooms and availability</summary><form className={styles.form} onSubmit={submitRoom}><fieldset className={styles.formFields} disabled={blocked} aria-label="Create room"><label>Room code<input value={roomCode} onChange={event => setRoomCode(event.target.value)} required maxLength={64} /></label><label>Room name<input value={roomName} onChange={event => setRoomName(event.target.value)} required maxLength={120} /></label><button disabled={blocked}>Add room</button></fieldset></form>
            <form className={styles.form} onSubmit={submitAvailability}>
              <fieldset className={styles.formFields} disabled={blocked} aria-label="Resource availability">
              <div className={styles.field}><label htmlFor="availability-resource-type">Resource type</label><select id="availability-resource-type" value={resourceType} disabled={Boolean(editingAvailability)} onChange={event => { setResourceType(event.target.value as "room" | "therapist"); setResourceID(""); }}><option value="room">Room</option><option value="therapist">Therapist</option></select></div>
              <div className={styles.field}><label htmlFor="availability-resource">{resourceType === "room" ? "Room" : "Therapist staff ID"}</label>{resourceType === "room" ? <select id="availability-resource" value={resourceID} onChange={event => setResourceID(event.target.value)} required disabled={Boolean(editingAvailability)}><option value="">Choose a room</option>{rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select> : <input id="availability-resource" value={resourceID} onChange={event => setResourceID(event.target.value)} required disabled={Boolean(editingAvailability)} />}</div>
              <label>Available from · Asia/Colombo<input type="datetime-local" value={availableStart} onChange={event => { setAvailableStart(event.target.value); setInvalidAvailabilityWindow(false); }} required /></label>
              <div className={styles.field}>
                <label htmlFor="availability-end">Available until · Asia/Colombo</label>
                <input id="availability-end" type="datetime-local" value={availableEnd} required
                  aria-invalid={invalidAvailabilityWindow || undefined} aria-describedby={invalidAvailabilityWindow ? "availability-end-error" : undefined}
                  onChange={event => { setAvailableEnd(event.target.value); setInvalidAvailabilityWindow(false); }} />
                {invalidAvailabilityWindow && <p id="availability-end-error" role="alert" className={styles.fieldError}>{windowError}</p>}
              </div>
              <button disabled={busy}>{editingAvailability ? "Save availability change" : "Record availability"}</button>{editingAvailability && <button type="button" onClick={() => { setEditingAvailability(null); setAvailableStart(""); setAvailableEnd(""); setInvalidAvailabilityWindow(false); }}>Discard change</button>}
              </fieldset>
            </form></details></>}
      </aside>
    </div>
  </div>;
}
