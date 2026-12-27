"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { listSessions, type Session } from "@/features/scheduling/api";
import styles from "./reception-desk.module.css";

function todayClinicDate(): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date()).map(part => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function ReceptionDeskView() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [scheduleUnavailable, setScheduleUnavailable] = useState(false);

  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Colombo",
  }).format(new Date());

  useEffect(() => {
    const controller = new AbortController();
    const start = new Date(`${todayClinicDate()}T00:00:00+05:30`);
    const end = new Date(start.getTime() + 86_400_000);
    listSessions(start.toISOString(), end.toISOString(), controller.signal).then(
      result => {
        if (!controller.signal.aborted) {
          setSessions(result.items ?? []);
          setScheduleUnavailable(false);
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setSessions(null);
          setScheduleUnavailable(true);
        }
      },
    );
    return () => controller.abort();
  }, []);

  const booked = sessions?.filter(s => s.status === "booked").length ?? 0;
  const inProgress = sessions?.filter(s => s.status === "in_progress").length ?? 0;
  const completed = sessions?.filter(s => s.status === "completed").length ?? 0;

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div>
        <p className={styles.eyebrow} suppressHydrationWarning>{today.toUpperCase()} · RECEPTION</p>
        <h1>Every visit begins here.</h1>
        <p>Find an existing patient before creating a new record.</p>
      </div>
      <Link className={styles.primary} href="/patients?action=register">+ Register patient</Link>
    </header>

    <section className={styles.banner} aria-labelledby="patient-start-title">
      <div>
        <h2 id="patient-start-title">A thoughtful start to every visit</h2>
        <p>Search the clinic registry, then open the patient record or complete registration.</p>
      </div>
      <Link className={styles.secondary} href="/patients">Find a patient</Link>
    </section>

    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby="registry-title">
        <p className={styles.eyebrow}>PATIENT RECORDS</p>
        <h2 id="registry-title">Registration and search</h2>
        <p>The patient registry uses your staff session. Registration, identity checks, and demographic updates are saved through the protected patient service.</p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/patients">Open patient registry</Link>
          <Link className={styles.secondary} href="/patients?action=register">Register a patient</Link>
        </div>
      </section>
      <section className={styles.card} aria-labelledby="schedule-title">
        <p className={styles.eyebrow}>TODAY&apos;S SCHEDULE</p>
        <h2 id="schedule-title">Clinic sessions today (Asia/Colombo)</h2>
        {scheduleUnavailable ? (
          <p role="status">Today&apos;s schedule could not be loaded right now. Open the scheduling workspace to refresh room and therapist bookings.</p>
        ) : sessions === null ? (
          <p role="status">Loading today&apos;s booked sessions…</p>
        ) : sessions.length === 0 ? (
          <p role="status">No sessions are booked for today yet. Use the scheduling area to check availability and book eligible patients.</p>
        ) : (
          <p role="status">{booked} booked · {inProgress} in progress · {completed} completed today. Clinical delivery observations remain hidden from reception.</p>
        )}
        <div className={styles.actions}><Link className={styles.secondary} href="/scheduling">Open scheduling area</Link></div>
      </section>
    </div>
  </div>;
}
