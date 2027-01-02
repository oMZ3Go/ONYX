import { useMemo, useSyncExternalStore } from "react";

const key = "onyx:studio:recent-inks:v1";
const changed = "onyx:studio:recent-inks-changed";
const empty = "[]";
let session = empty;
let sessionOnly = false;

export function isInk(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function readStorage() {
  if (sessionOnly) return session;
  try {
    return window.localStorage.getItem(key) ?? empty;
  } catch {
    return session;
  }
}

function colors(raw: string): string[] {
  if (raw.length > 1024) return [];
  try {
    const stored: unknown = JSON.parse(raw);
    if (Array.isArray(stored))
      return [...new Set(stored.filter(isInk).map((value) => value.toLowerCase()))].slice(0, 6);
  } catch {
    // Discard a malformed preference without touching the design or other preferences.
  }
  return [];
}

export function rememberInk(value: string) {
  if (typeof document !== "undefined" && document.querySelector(".ds-page[data-practice]")) return;
  if (!isInk(value)) return;
  const ink = value.toLowerCase();
  const current = colors(readStorage());
  if (current[0] === ink) return;
  session = JSON.stringify([ink, ...current.filter((color) => color !== ink)].slice(0, 6));
  try {
    window.localStorage.setItem(key, session);
  } catch {
    sessionOnly = true;
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(notify: () => void) {
  session = readStorage();
  const update = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      session = readStorage();
      notify();
    }
  };
  window.addEventListener("storage", update);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(changed, notify);
  };
}

export function useRecentInks() {
  const stored = useSyncExternalStore(
    subscribe,
    () => session,
    () => empty,
  );
  return useMemo(() => colors(stored), [stored]);
}
