import { useEffect, useState, useSyncExternalStore } from "react";
import {
  createPerformancePolicy,
  effectCeiling,
  initialQuality,
  readPerformanceMode,
  type PerformanceMode,
  type PerformanceQuality,
} from "./performance-policy";

export {
  performanceModes,
  type PerformanceMode,
  type PerformanceQuality,
} from "./performance-policy";

const key = "onyx-studio-performance-v1";
const changed = "onyx-studio-performance-change";
let sessionMode: PerformanceMode | undefined;

function readMode() {
  if (sessionMode) return sessionMode;
  try {
    return readPerformanceMode(localStorage.getItem(key));
  } catch {
    return "auto";
  }
}

function setMode(mode: PerformanceMode) {
  try {
    localStorage.setItem(key, mode);
    sessionMode = undefined;
  } catch {
    sessionMode = mode;
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      sessionMode = undefined;
      notify();
    }
  };
  window.addEventListener(changed, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", onStorage);
  };
}

function observeInteractions(update: (quality: PerformanceQuality) => void) {
  const hints = navigator as Navigator & {
    deviceMemory?: number;
    connection?: EventTarget & { saveData?: boolean };
  };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const signals = () => ({
    cores: hints.hardwareConcurrency,
    memory: hints.deviceMemory,
    saveData: hints.connection?.saveData,
    reduceMotion: motion.matches,
    backdrop: CSS.supports("backdrop-filter", "blur(1px)"),
  });
  let limit = effectCeiling(signals());
  let policy = createPerformancePolicy(limit, initialQuality(signals()));
  // No synthetic test or persistent hardware profile. Discard first-paint and
  // font-loading work, including the first interval after visibility changes.
  let start = performance.now() + 500;
  const debug = window as Window & { onyxPerformance?: () => unknown };
  if (process.env.NODE_ENV === "development") {
    debug.onyxPerformance = () => ({
      ...policy.status,
      ...signals(),
      hidden: document.hidden,
      warmupUntil: start,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
    });
  }
  let frame = 0;
  let previous = 0;
  let until = 0;
  let inputLag = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = previous = inputLag = 0;
    start = performance.now() + 250;
    policy.reset();
  };
  const refresh = () => {
    // NetworkInformation also fires on RTT/downlink changes, even when
    // saveData is unchanged. Do not lose the stable quality on those events.
    const next = effectCeiling(signals());
    if (next === limit) return;
    stop();
    limit = next;
    policy = createPerformancePolicy(limit, initialQuality(signals()));
    update(policy.quality);
  };
  const tick = (now: number) => {
    frame = 0;
    if (document.hidden) return;
    const ready =
      now >= start && document.readyState === "complete" && document.fonts.status !== "loading";
    if (!ready) inputLag = 0;
    else if (previous) {
      const before = policy.quality;
      const after = policy.sample(now, now - previous, inputLag);
      if (before !== after) update(after);
      inputLag = 0;
    }
    previous = ready ? now : 0;
    if (now < until) frame = requestAnimationFrame(tick);
  };
  // A finite tail samples the transition or repaint following input. This
  // does no layout reads, creates no benchmarks and goes idle between edits.
  const interact = (event: Event) => {
    if (limit === "low" || document.hidden) return;
    if (event.type === "pointermove" && !(event as PointerEvent).buttons) return;
    const now = performance.now();
    inputLag = Math.max(inputLag, now - event.timeStamp);
    until = now + 440;
    if (!frame) {
      previous = 0;
      frame = requestAnimationFrame(tick);
    }
  };
  const events = ["pointerdown", "pointermove", "pointerup", "keydown", "wheel", "resize"];
  for (const event of events)
    window.addEventListener(event, interact, { capture: true, passive: true });
  document.addEventListener("visibilitychange", stop);
  motion.addEventListener("change", refresh);
  hints.connection?.addEventListener("change", refresh);
  update(policy.quality);
  return () => {
    stop();
    if (process.env.NODE_ENV === "development") delete debug.onyxPerformance;
    for (const event of events) window.removeEventListener(event, interact, true);
    document.removeEventListener("visibilitychange", stop);
    motion.removeEventListener("change", refresh);
    hints.connection?.removeEventListener("change", refresh);
  };
}

/** Interface effects only. Camera, original assets and render density stay independent. */
export function usePerformance() {
  const mode = useSyncExternalStore(subscribe, readMode, () => "auto" as const);
  const [adaptive, setAdaptive] = useState<PerformanceQuality>("balanced");
  useEffect(() => {
    if (mode === "auto") return observeInteractions(setAdaptive);
  }, [mode]);
  return { mode, setMode, quality: mode === "auto" ? adaptive : mode };
}
