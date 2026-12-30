import { useMemo, useState, useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/config";
import {
  defaultDesktopLayout,
  desktopLayoutKey,
  oldDesktopLayoutKey,
  readDesktopLayout,
  type UpdateLayout,
  type DesktopLayout,
} from "./desktop-layout";
import { panelPreferenceKey } from "./panel-layout";

let memory: string | null = null;
let unsaved = false;
const changed = "onyx-desktop-layout-change";
function snapshot() {
  if (unsaved && memory !== null) return memory;
  try {
    return (
      localStorage.getItem(desktopLayoutKey) ??
      localStorage.getItem(oldDesktopLayoutKey) ??
      localStorage.getItem(panelPreferenceKey) ??
      ""
    );
  } catch {
    return memory ?? "";
  }
}
function subscribe(notify: () => void) {
  const external = (event: StorageEvent) => {
    if (event.key === desktopLayoutKey || event.key === null) {
      unsaved = false;
      memory = event.newValue;
    }
    if (
      event.key === desktopLayoutKey ||
      event.key === oldDesktopLayoutKey ||
      event.key === panelPreferenceKey ||
      event.key === null
    )
      notify();
  };
  window.addEventListener("storage", external);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", external);
    window.removeEventListener(changed, notify);
  };
}
export function useDesktopLayout(defaultWidth: number, locale: Locale) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const base = useMemo(
    () => defaultDesktopLayout(defaultWidth, locale === "ar" ? "left" : "right"),
    [defaultWidth, locale],
  );
  const layout = useMemo(() => readDesktopLayout(raw, base), [raw, base]);
  // Only a confirmed arrangement writes the store. Preview also leaves onboarding intact.
  const [preview, setPreview] = useState<DesktopLayout | null>(null);
  const update: UpdateLayout = (change) => {
    const current = readDesktopLayout(snapshot(), base);
    const next = change(current);
    if (current === next && current !== base) return;
    memory = JSON.stringify(next);
    try {
      localStorage.setItem(desktopLayoutKey, memory);
      unsaved = false;
    } catch {
      unsaved = true;
    }
    window.dispatchEvent(new Event(changed));
  };
  return [preview ?? layout, update, raw !== null && layout === base, setPreview, layout] as const;
}
