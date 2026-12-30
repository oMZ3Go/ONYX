import { parsePanelPreferences } from "./panel-layout";

export const desktopPanels = ["library", "layers"] as const;
export const presets = ["stacked", "adjacent", "split"] as const;
export type DesktopPanel = (typeof desktopPanels)[number];
export type Preset = (typeof presets)[number];
export type DockSide = "left" | "right";
export interface DesktopLayout {
  version: 3;
  preset: Preset;
  side: DockSide;
  /** Only implicit defaults follow the UI locale. */
  followLocale?: boolean;
  /** Physical top or left, independent of the interface language. */
  first: DesktopPanel;
  widths: Record<DesktopPanel, number>;
  stackWidth: number;
  collapsed: Record<DesktopPanel, boolean>;
  /** Library share of the expanded stack. */
  split: number;
}
export type UpdateLayout = (change: (current: DesktopLayout) => DesktopLayout) => void;
export const desktopLayoutKey = "onyx-studio-desktop-v3";
export const oldDesktopLayoutKey = "onyx-studio-desktop-v2";
export function defaultDesktopLayout(width = 320, side: DockSide = "left"): DesktopLayout {
  return {
    version: 3,
    preset: "stacked",
    side,
    first: "library",
    widths: { library: width, layers: width },
    stackWidth: width,
    collapsed: { library: false, layers: false },
    split: 0.5,
  };
}

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

export function readDesktopLayout(
  raw: string | null,
  base = defaultDesktopLayout(),
): DesktopLayout {
  if (!raw) return base;
  try {
    const saved = JSON.parse(raw);
    const width = (value: unknown) => bounded(value, 260, 440, base.stackWidth);
    const split = (value: unknown) => bounded(value, 0.1, 0.9, 0.5);
    if (
      saved?.version === 3 &&
      presets.includes(saved.preset) &&
      desktopPanels.includes(saved.first) &&
      (saved.side === "left" || saved.side === "right")
    ) {
      return {
        version: 3,
        preset: saved.preset,
        first: saved.first,
        side: saved.followLocale === true ? base.side : saved.side,
        ...(saved.followLocale === true && { followLocale: true }),
        widths: { library: width(saved.widths?.library), layers: width(saved.widths?.layers) },
        stackWidth: width(saved.stackWidth),
        collapsed: {
          library: saved.collapsed?.library === true,
          layers: saved.collapsed?.layers === true,
        },
        split: split(saved.split),
      };
    }
    // Merge the old Properties column into Layers, retaining its position when Layers was hidden.
    if (saved?.version === 2) {
      const { left, right } = saved.columns;
      if (!Array.isArray(left) || !Array.isArray(right)) return base;
      const all = [...left, ...right];
      if (all.length !== 3 || !["library", "properties", "layers"].every((id) => all.includes(id)))
        return base;
      const hidden = (id: string) => Array.isArray(saved.hidden) && saved.hidden.includes(id);
      const layers = hidden("layers") && !hidden("properties") ? "properties" : "layers";
      const libSide = left.includes("library") ? "left" : "right";
      const layerSide = left.includes(layers) ? "left" : "right";
      const libWeight = bounded(saved.weights?.library, 0.001, 8, 1);
      const layerWeight = bounded(saved.weights?.[layers], 0.001, 8, 1);
      return {
        ...base,
        preset: libSide === layerSide ? "stacked" : "split",
        side: libSide,
        first: all.indexOf("library") < all.indexOf(layers) ? "library" : "layers",
        widths: {
          library: width(saved.widths?.[libSide]),
          layers: width(saved.widths?.[layerSide]),
        },
        stackWidth: width(saved.widths?.[libSide]),
        collapsed: {
          library: saved.collapsed?.[libSide] === true || hidden("library"),
          layers: saved.collapsed?.[layerSide] === true || hidden(layers),
        },
        split: split(libWeight / (libWeight + layerWeight)),
      };
    }
    if (
      saved?.version == null &&
      (typeof saved?.library === "number" || typeof saved?.inspector === "number")
    ) {
      const legacy = parsePanelPreferences(raw);
      return {
        ...base,
        preset: "split",
        side: "left",
        widths: { library: legacy.library, layers: legacy.inspector },
        split: split(legacy.split),
      };
    }
  } catch {
    // Unknown or incomplete preferences recover without writing or touching the mobile dock.
  }
  return base;
}

export function otherPanel(panel: DesktopPanel): DesktopPanel {
  return panel === "library" ? "layers" : "library";
}

export function panelSide(layout: DesktopLayout, panel: DesktopPanel): DockSide {
  return layout.preset !== "split" ? layout.side : layout.first === panel ? "left" : "right";
}

export type DropZone = "top" | "bottom" | "left" | "right" | "split-left" | "split-right";
/** Physical drop regions are anchored to the stationary panel and stay put
 * throughout the gesture, even as the live workspace moves behind the dialog. */
export function panelTargets(width: number, height: number, center: number) {
  const anchor = Math.max(0.21 * width, Math.min(0.79 * width, center));
  const left = anchor - width * 0.095,
    right = anchor + width * 0.095;
  const start = left * 0.54,
    end = width - (width - right) * 0.54;
  const area = (zone: DropZone, x: number, stop: number, y = 0, bottom = height) => ({
    zone,
    left: x,
    top: y,
    width: stop - x,
    height: bottom - y,
  });
  return [
    area("split-left", 0, start),
    area("left", start, left),
    area("top", left, right, 0, height / 2),
    area("bottom", left, right, height / 2),
    area("right", right, end),
    area("split-right", end, width),
  ];
}
export function panelTargetAt(
  targets: ReturnType<typeof panelTargets>,
  x: number,
  y: number,
  previous: DropZone | null,
) {
  const inside = (box: (typeof targets)[number], margin: number) =>
    x >= box.left - margin &&
    x <= box.left + box.width + margin &&
    y >= box.top - margin &&
    y <= box.top + box.height + margin;
  const prior = targets.find((box) => box.zone === previous);
  if (prior && inside(prior, 6)) return previous;
  return targets.find((box) => inside(box, 0))?.zone ?? null;
}
export function placePanel(
  layout: DesktopLayout,
  panel: DesktopPanel,
  zone: DropZone,
): DesktopLayout {
  const other = otherPanel(panel);
  const preset = zone.startsWith("split")
    ? "split"
    : zone === "top" || zone === "bottom"
      ? "stacked"
      : "adjacent";
  return {
    ...layout,
    preset,
    side: panelSide(layout, other),
    first: zone === "top" || zone === "left" || zone === "split-left" ? panel : other,
    collapsed: { library: false, layers: false },
  };
}

/** Keep at least 420px for the canvas, after 16px outer insets and two 12px gaps. */
export function dockWidths(layout: DesktopLayout, viewportWidth: number) {
  const stacked = layout.preset === "stacked";
  const { library, layers } = layout.collapsed;
  const limit = Math.max(520, viewportWidth - 32 - 24 - 420);
  const result = {
    library: library ? 44 : layout.widths.library,
    layers: layers ? 44 : layout.widths.layers,
    maximum: { library: 440, layers: 440 },
  };
  if (stacked) {
    result.library = result.layers = library && layers ? 44 : layout.stackWidth;
  } else {
    const sum = result.library + result.layers;
    if (sum > limit) {
      const ratio = (limit - 520) / (sum - 520);
      result.library = Math.round(260 + (result.library - 260) * ratio);
      result.layers = limit - result.library;
    }
    result.maximum.library = Math.min(440, limit - result.layers);
    result.maximum.layers = Math.min(440, limit - result.library);
  }
  return result;
}

export function stackHeights(layout: DesktopLayout, height: number) {
  const available = Math.max(0, height - 12);
  const minimum = Math.min(180, Math.floor(available * 0.4));
  const first = layout.first;
  const second = otherPanel(first);
  const ratio = first === "library" ? layout.split : 1 - layout.split;
  const start = layout.collapsed[first]
    ? Math.min(46, available / 2)
    : layout.collapsed[second]
      ? Math.max(available - 46, available / 2)
      : Math.max(minimum, Math.min(available - minimum, available * ratio));
  return { available, minimum, start };
}
