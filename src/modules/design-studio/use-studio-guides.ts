import { useMemo, useSyncExternalStore } from "react";

export const studioGuidesKey = "onyx-studio-guides-v1";
const changed = "onyx-studio-guides-change";
const defaults = { grid: false, snap: false, outline: true, smart: false, rotation: true };
type Guide = keyof typeof defaults;
let memory: string | null = null;
let unsaved = false;
export function readStudioGuides(raw: string) {
  try {
    const value = JSON.parse(raw);
    if (value?.version === 1)
      return {
        grid: value.grid === true,
        snap: value.snap === true,
        outline: typeof value.outline === "boolean" ? value.outline : defaults.outline,
        smart: value.smart === true,
        rotation: value.rotation !== false,
      };
  } catch {
    /* A malformed or old preference uses the defaults. */
  }
  return defaults;
}
function snapshot() {
  if (unsaved) return memory ?? "";
  try {
    return localStorage.getItem(studioGuidesKey) ?? "";
  } catch {
    return memory ?? "";
  }
}
function subscribe(notify: () => void) {
  const storage = (e: StorageEvent) => {
    if (e.key !== studioGuidesKey && e.key !== null) return;
    unsaved = false;
    memory = e.newValue;
    notify();
  };
  window.addEventListener("storage", storage);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(changed, notify);
  };
}
function setGuide(key: Guide, value: boolean) {
  const current = readStudioGuides(snapshot());
  if (current[key] === value) return;
  memory = JSON.stringify({ version: 1, ...current, [key]: value });
  try {
    localStorage.setItem(studioGuidesKey, memory);
    unsaved = false;
  } catch {
    unsaved = true;
  }
  window.dispatchEvent(new Event(changed));
}
export function useStudioGuides() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  return [useMemo(() => readStudioGuides(raw), [raw]), setGuide] as const;
}
