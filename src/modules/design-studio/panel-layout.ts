export type PanelSize = "compact" | "medium" | "expanded";
export interface PanelPreferences {
  library: number;
  inspector: number;
  size: PanelSize;
  dock: "bottom";
  split: number;
}
export const defaultPanels: PanelPreferences = {
  library: 320,
  inspector: 320,
  size: "compact",
  dock: "bottom",
  split: 0.55,
};
export const mobileSheetSizeKey = "onyx-studio-sheet-size";
export const panelPreferenceKey = "onyx-studio-panels-v1";
export function parsePanelPreferences(value: string): PanelPreferences {
  try {
    const raw = JSON.parse(value) as Partial<PanelPreferences>;
    const width = (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(260, Math.min(440, v)) : 320;
    const fraction = (v: unknown, fallback: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
    return {
      library: width(raw.library),
      inspector: width(raw.inspector),
      size: raw.size === "medium" || raw.size === "expanded" ? raw.size : "compact",
      dock: "bottom",
      split: fraction(raw.split, 0.55),
    };
  } catch {
    return defaultPanels;
  }
}
export function panelWidths(
  width: number,
  preferences: Pick<PanelPreferences, "library" | "inspector">,
  collapsed: { library: boolean; inspector: boolean },
) {
  // Space excludes outer padding and both grid gaps. Keep a 320px camera area.
  const available = Math.max(520, width - 320);
  let library = collapsed.library ? 44 : preferences.library;
  let inspector = collapsed.inspector ? 44 : preferences.inspector;
  const excess = Math.max(0, library + inspector - available);
  if (excess) {
    const left = collapsed.library ? 0 : library - 260,
      right = collapsed.inspector ? 0 : inspector - 260;
    if (left + right) {
      library -= (excess * left) / (left + right);
      inspector -= (excess * right) / (left + right);
    }
  }
  return {
    library,
    inspector,
    libraryMaximum: Math.min(440, available - inspector),
    inspectorMaximum: Math.min(440, available - library),
  };
}
export function sheetSizes(viewportHeight: number, mainHeight: number) {
  // Reserve the tool rail and a garment preview above the sheet, including after
  // a rotation or a visual-viewport resize from the on-screen keyboard.
  const reserve = Math.min(206, Math.max(124, mainHeight * 0.54));
  const limit = Math.max(0, mainHeight - reserve);
  const target =
    viewportHeight <= 600
      ? Math.min(160, viewportHeight * 0.28)
      : Math.min(280, viewportHeight * 0.3);
  const compact = Math.min(target, mainHeight * 0.48, limit);
  const expanded = Math.max(compact, Math.min(mainHeight * 0.6, viewportHeight * 0.5, limit));
  return { compact, medium: (compact + expanded) / 2, expanded };
}

export function inspectorSplit(height: number, ratio: number) {
  const available = Math.max(0, height - 12);
  const minimum = Math.min(140, available * 0.35);
  const properties = Math.max(minimum, Math.min(available - minimum, available * ratio));
  return { available, minimum, maximum: available - minimum, properties };
}
