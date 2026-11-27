import { useEffect, useRef } from "react";

export async function api<T = any>(url: string, opts: { method?: string; body?: unknown } = {}) {
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { "content-type": "application/json" },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Appelle fn tout de suite puis toutes les `ms` millisecondes. */
export function usePoll(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current();
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}

/** Durée lisible : 0,59 ms · 97 ms · 8,2 s */
export function formatMs(ms: number) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
  if (ms < 10) return `${ms.toFixed(2).replace(".", ",")} ms`;
  return `${Math.round(ms)} ms`;
}
