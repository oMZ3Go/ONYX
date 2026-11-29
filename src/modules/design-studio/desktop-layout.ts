import { defaultPanels, parsePanelPreferences } from "./panel-layout";

export const desktopPanels = ["library", "properties", "layers"] as const;
export const dockSides = ["left", "right"] as const;
export type DesktopPanel = (typeof desktopPanels)[number];
export type DockSide = (typeof dockSides)[number];
export type Column = Record<DockSide, DesktopPanel[]>;
export interface DesktopLayout {
  version: 2;
  columns: Column;
  widths: Record<DockSide, number>;
  collapsed: Record<DockSide, boolean>;
  weights: Record<DesktopPanel, number>;
  hidden: DesktopPanel[];
}
export const desktopLayoutKey = "onyx-studio-desktop-v2";
export function defaultDesktopLayout(legacy = defaultPanels): DesktopLayout {
  const split = Math.min(0.9, Math.max(0.1, legacy.split));
  return {
    version: 2,
    columns: { left: ["library"], right: ["properties", "layers"] },
    widths: { left: legacy.library, right: legacy.inspector },
    collapsed: { left: false, right: false },
    weights: { library: 1, properties: split, layers: 1 - split },
    hidden: [],
  };
}
function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}
export function readDesktopLayout(raw: string | null, legacy: string | null = null): DesktopLayout {
  const fallback = defaultDesktopLayout(legacy ? parsePanelPreferences(legacy) : defaultPanels);
  if (!raw) return fallback;
  try {
    const layout = JSON.parse(raw);
    if (layout?.version !== 2 || !dockSides.every((side) => Array.isArray(layout.columns?.[side])))
      return fallback;
    const panels = [...layout.columns.left, ...layout.columns.right];
    if (panels.length !== 3 || !desktopPanels.every((id) => panels.includes(id))) return fallback;
    const result = defaultDesktopLayout();
    result.columns = { left: [...layout.columns.left], right: [...layout.columns.right] };
    result.hidden = desktopPanels.filter(
      (id) => Array.isArray(layout.hidden) && layout.hidden.includes(id),
    );
    for (const id of desktopPanels)
      result.weights[id] = bounded(layout.weights?.[id], 0.001, 8, result.weights[id]);
    for (const side of dockSides) {
      result.widths[side] = bounded(layout.widths?.[side], 260, 440, 320);
      result.collapsed[side] = layout.collapsed?.[side] === true;
    }
    return result;
  } catch {
    return fallback;
  }
}
export function moveDesktopPanel(
  layout: DesktopLayout,
  id: DesktopPanel,
  side: DockSide,
  index: number,
): DesktopLayout {
  const columns = {
    left: layout.columns.left.filter((p) => p !== id),
    right: layout.columns.right.filter((p) => p !== id),
  };
  columns[side].splice(Math.max(0, Math.min(columns[side].length, index)), 0, id);
  if (dockSides.every((dock) => columns[dock].join() === layout.columns[dock].join()))
    return layout;
  return { ...layout, columns, collapsed: { ...layout.collapsed, [side]: false } };
}
/** Distribute visible rows using their saved weights, reserving a usable floor for each. */
export function stackHeights(
  ids: DesktopPanel[],
  weights: DesktopLayout["weights"],
  height: number,
) {
  const available = Math.max(0, height - 12 * Math.max(0, ids.length - 1));
  const minimum = Math.min(140, (available / Math.max(1, ids.length)) * 0.7);
  const pixels = ids.map(() => 0);
  let open = ids.map((_, index) => index);
  let remaining = available;
  while (open.length) {
    const total = open.reduce((sum, index) => sum + weights[ids[index]!], 0);
    const small = open.filter((index) => (remaining * weights[ids[index]!]) / total < minimum);
    if (!small.length) {
      for (const index of open) pixels[index] = (remaining * weights[ids[index]!]) / total;
      break;
    }
    for (const index of small) pixels[index] = minimum;
    remaining -= minimum * small.length;
    open = open.filter((index) => !small.includes(index));
  }
  return { minimum, pixels, available };
}
