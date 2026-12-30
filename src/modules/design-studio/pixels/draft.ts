import { changed, initial, keys, type Settings } from "./process";

export type Section = "adjust" | "cutout" | "remove" | "effects" | "edges";
export type History = { past: Settings[]; now: Settings; future: Settings[] };
export const maxOperations = 40;

// Only the last operation is live. A tab change computes a view of its
// controls, without writing the draft, replaying filters or consuming Undo.
export function sectionOf(s: Settings): Section | undefined {
  if (s.key) return "remove";
  if (s.screen) return "effects";
  if (s.subject || s.paper || s.grid || s.flat || s.strokes.length) return "cutout";
  if (keys.some((k) => s.adjust[k])) return "adjust";
  if (s.fade || s.contour || s.softness !== initial.softness) return "edges";
}
export function controls(s: Settings, tab: Section, newSample = false): Settings {
  const current = sectionOf(s);
  // A color key targets source ink, before the live tonal adjustment.
  // Keep the native eyedropper and the worker on the same input pixels.
  if (current === "adjust" && tab === "remove") return s;
  if (!current || (current === tab && !newSample)) return s;
  const { steps = [], ...active } = s;
  return { ...initial, steps: changed(active) ? [...steps, active] : steps };
}
export function record(h: History, part: Partial<Settings>, group = false, base = h.now): History {
  if ((base.steps?.length ?? 0) >= maxOperations) return h;
  const now = { ...base, ...part };
  if (
    base === h.now &&
    Object.keys(part).every((k) => Object.is(part[k as keyof Settings], base[k as keyof Settings]))
  )
    return h;
  return { past: group ? h.past : [...h.past.slice(-39), h.now], now, future: [] };
}
