"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./heritage.module.css";
import { apiGet, apiMutation, APIRequestError, canOpenArea, isMutationInFlight, login, sessionExpiredEvent, type StaffSession } from "@/lib/api-client";

type SessionContextValue = {
  session: StaffSession | null; loading: boolean; error: string;
  refresh: () => Promise<void>; signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>; signingOut: boolean;
};
const SessionContext = createContext<SessionContextValue | null>(null);

export function useStaffSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Staff session provider is missing.");
  return value;
}

export function StaffSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const generation = useRef(0);
  const pending = useRef<Promise<void> | null>(null);
  const path = usePathname();
  const router = useRouter();
  const syntheticPreview =
    process.env.NODE_ENV === "development" &&
    (path === "/clinical/preview" || path === "/patients/preview" || path === "/inventory/preview");
  const publicPage =
    path === "/sign-in" ||
    path === "/sign-up" ||
    path === "/" ||
    syntheticPreview;

  const refresh = useCallback(async () => {
    if (pending.current) return pending.current;
    const current = generation.current;
    pending.current = (async () => {
      try {
        const value = await apiGet<StaffSession>("/auth/session");
        if (current === generation.current) { setSession(value); setError(""); }
      } catch (error) {
        if (current !== generation.current) return;
        setSession(null);
        setError(error instanceof APIRequestError && error.status === 401 ? "" : "Session lookup is unavailable. Retry when the service is ready.");
      } finally {
        if (current === generation.current) setLoading(false);
        pending.current = null;
      }
    })();
    return pending.current;
  }, []);

  const signIn = async (identifier: string, password: string) => {
    const value = await login(identifier, password);
    generation.current++;
    setSession(value); setLoading(false); setError("");
  };

  useEffect(() => {
    let active = true;
    const restore = () => { if (active && !isMutationInFlight()) void refresh(); };
    const expired = () => { generation.current++; setSession(null); setLoading(false); setError("Your session ended. Sign in again."); };
    if (active) void refresh();
    window.addEventListener("focus", restore);
    window.addEventListener(sessionExpiredEvent, expired);
    return () => { active = false; window.removeEventListener("focus", restore); window.removeEventListener(sessionExpiredEvent, expired); };
  }, [refresh]);

  useEffect(() => {
    if (!session) return;
    const expires = Date.parse(session.expiresAt) - Date.now();
    const timer = window.setTimeout(() => {
      if (Date.now() < Date.parse(session.expiresAt)) { void refresh(); return; }
      generation.current++; setSession(null); setError("Your session ended. Sign in again.");
    }, Math.max(0, Math.min(expires, 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [session, refresh]);

  useEffect(() => {
    if (!publicPage && !loading && !session && !error) router.replace("/sign-in");
  }, [publicPage, loading, session, error, router]);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true); setError("");
    try {
      await apiMutation<void>("/auth/logout");
      generation.current++; setSession(null); router.replace("/sign-in");
    } catch (error) {
      if (error instanceof APIRequestError && error.status === 401) {
        generation.current++; setSession(null); router.replace("/sign-in");
      } else setError("Sign out could not be confirmed. Try again; your session may still be active.");
    } finally { setSigningOut(false); }
  };

  let content = children;
  if (!publicPage) {
    if (loading) content = <main id="main" data-skip-target tabIndex={-1} className={`${styles.theme} ${styles.stateShell}`}><section role="status" className={styles.stateCard}><p className={styles.eyebrow}>STAFF WORKSPACE</p><h1>Checking your session…</h1></section></main>;
    else if (!session) content = <main id="main" data-skip-target tabIndex={-1} className={`${styles.theme} ${styles.stateShell}`}><section role="status" className={styles.stateCard} aria-labelledby="session-state-title">
      <p className={styles.eyebrow}>STAFF SIGN-IN</p><h1 id="session-state-title">Sign in to continue.</h1>
      <p>{error === "Your session ended. Sign in again." ? "Your staff session has ended. Sign in again before continuing with protected records." : error || "Sign in before continuing with protected records."}</p>
      {error && error !== "Your session ended. Sign in again." && <button className={styles.secondary} onClick={() => void refresh()}>Retry session lookup</button>}
      <Link className={styles.primary} href="/sign-in">Return to sign-in</Link>
    </section></main>;
    else if (!canOpenArea(path, session.roles)) content = <main id="main" data-skip-target tabIndex={-1} className={`${styles.theme} ${styles.stateShell}`}><section className={styles.stateCard} aria-labelledby="access-state-title">
      <p className={styles.eyebrow}>ACCESS RESTRICTED</p><h1 id="access-state-title">This record is not available to you.</h1>
      <p>Your account does not have permission for this record or action. Return to your workspace or contact the clinic administrator.</p>
      <Link className={styles.primary} href="/workspace">Return to workspace</Link>
    </section></main>;
  }
  return <SessionContext.Provider value={{ session, loading, error, refresh, signIn, signOut, signingOut }}>
    {session && error && <p role="alert" className={`${styles.theme} ${styles.error}`}>{error}</p>}
    {content}
  </SessionContext.Provider>;
}
