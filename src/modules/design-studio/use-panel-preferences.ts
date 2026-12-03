import { useSyncExternalStore } from "react";
import { mobileSheetSizeKey, panelPreferenceKey, type PanelSize } from "./panel-layout";

const changed = "onyx-sheet-size-change";
const fullscreenKey = "onyx-studio-sheet-fullscreen";
const pinnedKey = "onyx-studio-sheet-pinned";
const sessionSettings = new Map<string, boolean>();
function setting(key: string) {
  try {
    return sessionSettings.get(key) ?? localStorage.getItem(key) === "true";
  } catch {
    return sessionSettings.get(key) ?? false;
  }
}
const fullscreenSnapshot = () => setting(fullscreenKey);
const pinnedSnapshot = () => setting(pinnedKey);

function isSize(value: unknown): value is PanelSize {
  return value === "compact" || value === "medium" || value === "expanded";
}

function snapshot(): PanelSize | null {
  try {
    const saved = localStorage.getItem(mobileSheetSizeKey);
    if (isSize(saved)) return saved;
    // v1 also contains the original desktop widths/split. Read its one surviving
    // mobile setting without altering that record or its desktop migration path.
    const legacy = JSON.parse(localStorage.getItem(panelPreferenceKey) ?? "null");
    return isSize(legacy?.size) ? legacy.size : null;
  } catch {
    return null;
  }
}

function subscribe(notify: () => void) {
  function storage(event: StorageEvent) {
    if (
      event.key === null ||
      event.key === fullscreenKey ||
      event.key === pinnedKey ||
      event.key === mobileSheetSizeKey ||
      event.key === panelPreferenceKey
    ) {
      if (event.key) sessionSettings.delete(event.key);
      else sessionSettings.clear();
      notify();
    }
  }
  window.addEventListener("storage", storage);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(changed, notify);
  };
}

function toggle(key: string) {
  const next = !setting(key);
  try {
    localStorage.setItem(key, String(next));
    sessionSettings.delete(key);
  } catch {
    sessionSettings.set(key, next);
  }
  window.dispatchEvent(new Event(changed));
}

export function usePanelPreferences() {
  const savedSize = useSyncExternalStore(subscribe, snapshot, () => null);
  const fullscreen = useSyncExternalStore(subscribe, fullscreenSnapshot, () => false);
  const pinned = useSyncExternalStore(subscribe, pinnedSnapshot, () => false);
  return {
    savedSize,
    fullscreen,
    pinned,
    toggleFullscreen: () => toggle(fullscreenKey),
    togglePin: () => toggle(pinnedKey),
  };
}
