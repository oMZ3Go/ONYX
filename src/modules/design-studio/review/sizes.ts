import type { Locale } from "@/i18n/config";
import { availableVariants } from "../catalog/selectors";
import type { EditorProject } from "../editor/document";
import type { SizeMeasurements, StudioCatalog } from "../types";

export interface ReviewSize {
  readonly id: string;
  readonly label: string;
  readonly available: boolean;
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
  return (variant?.sizes ?? []).map(({ label, ...size }) => ({ ...size, label: label[locale] }));
}

export function reviewQuantity(project: EditorProject) {
  return project.review?.quantity ?? 1;
}

export function isQuantity(value: number) {
  return Number.isSafeInteger(value) && value >= 1;
}
