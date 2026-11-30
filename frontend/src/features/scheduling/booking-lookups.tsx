"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api-client";

export type BookingStage = { planId: string; stageId: string; stageLabel: string };
export type TherapistLabel = { id: string; label: string };

// Key the rendered state as well as requests: an old patient's/date's options
// must disappear on the first render, before effect cleanup runs.
export function useBookingLookup<T>(url: string, cursorField: string, revision: number) {
  const key = `${url}|${revision}`;
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{ key: string; items: T[]; next: string | null; loading: boolean; error: boolean }>({ key: "", items: [], next: null, loading: false, error: false });

  const read = useCallback(async (cursor = "", previous: T[] = []) => {
    if (!url) return;
    const current = ++generation.current;
    pending.current?.abort();
    const controller = new AbortController(); pending.current = controller;
    setResult({ key, items: previous, next: cursor || null, loading: true, error: false });
    try {
      const response = await apiGet<{ items: T[] } & Record<string, unknown>>(`${url}${cursor ? `&${cursorField === "nextAfterPlanId" ? "afterPlanId" : "afterId"}=${encodeURIComponent(cursor)}` : ""}`, controller.signal);
      if (current !== generation.current) return;
      const all = [...previous, ...(response.items ?? [])];
      const unique = [...new Map(all.map(item => {
        const value = item as { id?: string; stageId?: string };
        return [value.id ?? value.stageId, item];
      })).values()];
      setResult({ key, items: unique, next: typeof response[cursorField] === "string" ? response[cursorField] as string : null, loading: false, error: false });
    } catch {
      if (current === generation.current) setResult({ key, items: previous, next: cursor || null, loading: false, error: true });
    }
  }, [url, key, cursorField]);

  useEffect(() => {
    let active = true;
    const counter = generation;
    Promise.resolve().then(() => { if (active) void read(); });
    return () => { active = false; counter.current++; pending.current?.abort(); };
  }, [read]);

  const current = result.key === key;
  return {
    items: current ? result.items : [], next: current ? result.next : null,
    loading: Boolean(url) && (!current || result.loading), error: current && result.error,
    ready: Boolean(url) && current && !result.loading && !result.error,
    retry: () => void read(),
    more: () => { if (current && result.next && !result.loading) void read(result.next, result.items); },
  };
}
