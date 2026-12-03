import { useMemo, useSyncExternalStore } from "react";
import { desktopLayoutKey, readDesktopLayout, type DesktopLayout } from "./desktop-layout";
import { panelPreferenceKey } from "./panel-layout";

let memory: string | null = null;
let unsaved = false;
const changed = "onyx-desktop-layout-change";
function snapshot() {
  if (unsaved && memory !== null) return memory;
  try {
    return (
      localStorage.getItem(desktopLayoutKey) ??
      `legacy:${localStorage.getItem(panelPreferenceKey) ?? ""}`
    );
  } catch {
    return memory ?? "";
  }
}
function parse(raw: string, defaultWidth: number) {
  if (raw === "legacy:" || raw === "") {
    const layout = readDesktopLayout(null);
    return { ...layout, widths: { left: defaultWidth, right: defaultWidth } };
  }
  return raw.startsWith("legacy:") ? readDesktopLayout(null, raw.slice(7)) : readDesktopLayout(raw);
}
function subscribe(notify: () => void) {
  const external = (event: StorageEvent) => {
    if (event.key === desktopLayoutKey || event.key === null) {
      unsaved = false;
      memory = event.newValue;
    }
    if (event.key === desktopLayoutKey || event.key === panelPreferenceKey || event.key === null)
      notify();
  };
  window.addEventListener("storage", external);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", external);
    window.removeEventListener(changed, notify);
  };
}
export function useDesktopLayout(defaultWidth: number) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  const layout = useMemo(() => parse(raw, defaultWidth), [raw, defaultWidth]);
  function update(change: (current: DesktopLayout) => DesktopLayout) {
    const current = parse(snapshot(), defaultWidth);
    const next = change(current);
    if (current === next) return;
    memory = JSON.stringify(next);
    try {
      localStorage.setItem(desktopLayoutKey, memory);
      unsaved = false;
    } catch {
      unsaved = true;
    }
    window.dispatchEvent(new Event(changed));
  }
  return [layout, update] as const;
}
