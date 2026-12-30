import type { Locale } from "@/i18n/config";
import { availableVariants } from "../catalog/selectors";
import type { EditorProject, SizeLine } from "../editor/document";
import type { SizeMeasurements, StudioCatalog } from "../types";

export interface ReviewSize {
  readonly id: string;
  readonly label: string;
  readonly available: boolean;
  readonly quantityLimit?: number;
  readonly measurements?: SizeMeasurements;
}

/** Match the actual garment and catalog revision, never another variant's fit. */
export function reviewSizes(
  project: EditorProject,
  locale: Locale,
  catalog: StudioCatalog,
): readonly ReviewSize[] {
  if (project.catalogRevision !== catalog.revision) return [];
  const { productId, variantId } = project.garment;
  const product = catalog.products.find((item) => item.id === productId);
  if (!product) return [];
  const variant = availableVariants(product).find((item) => item.id === variantId);
  return (variant?.sizes ?? []).map(({ label, measurements, ...size }) => {
    const valid =
      measurements &&
      (measurements.unit === "in" || measurements.unit === "cm") &&
      [measurements.chest, measurements.length, measurements.sleeve, measurements.shoulder].every(
        (value) => value === undefined || (Number.isFinite(value) && value > 0),
      );
    return { ...size, label: label[locale], ...(valid ? { measurements } : {}) };
  });
}

export function reviewQuantity(project: EditorProject) {
  return project.review?.quantity ?? 1;
}

export function isQuantity(value: number) {
  return Number.isSafeInteger(value) && value >= 1;
}

export function selectedLines(project: EditorProject): SizeLine[] {
  const { sizeId } = project.garment;
  return sizeId
    ? [{ sizeId, quantity: reviewQuantity(project) }, ...(project.review?.otherSizes ?? [])]
    : [];
}

/** The first line is the current selection in both legacy and multi-size projects. */
export function chooseSize(lines: SizeLine[], sizeId: string, mode: "replace" | "add" = "replace") {
  const active = lines[0];
  const existing = lines.find((line) => line.sizeId === sizeId);
  if (mode === "add") return active && !existing ? [{ sizeId, quantity: 1 }, ...lines] : lines;
  if (active?.sizeId === sizeId) return lines;
  if (existing) return [existing, ...lines.filter((line) => line !== existing)];
  return [{ sizeId, quantity: active?.quantity ?? 1 }, ...lines.slice(1)];
}

export function centimeter(value: number, unit: SizeMeasurements["unit"], locale: Locale) {
  return (
    (unit === "in" ? value * 2.54 : value).toLocaleString(locale, { maximumFractionDigits: 1 }) +
    (locale === "ar" ? " سم" : " cm")
  );
}
