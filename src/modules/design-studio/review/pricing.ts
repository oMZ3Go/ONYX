import type { DisplayPrice } from "@/modules/catalog/contracts";
import type { EditorProject, SizeLine } from "../editor/document";
import type { Region } from "../editor/garment-parts";
import type { GarmentVariant, Side, StudioCatalog } from "../types";
import { isQuantity } from "./sizes";

type PrintRule = { minorUnits: number; basis: "piece" | "order" };
type Conversion = Pick<DisplayPrice, "currency" | "scale"> & {
  source: string;
  // Target minor units per source minor unit, rounded once at subtotal.
  numerator: number;
  denominator: number;
};
export interface PricingRules {
  readonly version: string;
  readonly quantityLimit?: number;
  readonly adjustments?: Readonly<Record<string, number>>;
  readonly printing?: Partial<Record<Side | "bundle", PrintRule>>;
  readonly conversion?: Conversion;
}
export interface ReviewConfiguration {
  productId: string;
  variant: GarmentVariant;
  version: string;
  quantityLimit: number;
}
export interface ReviewProvider {
  read(catalog: StudioCatalog, project: EditorProject): ReviewConfiguration | null;
}

// The Studio catalog reader already owns I/O. Keep the quote a synchronous
// projection of its versioned result. There is no second request or price cache.
export const catalogReview: ReviewProvider = {
  read(catalog, project) {
    if (catalog.revision !== project.catalogRevision) return null;
    const { productId, variantId } = project.garment;
    const product = catalog.products.find((p) => p.active && p.id === productId);
    const variant = product?.variants.find((v) => v.active && v.id === variantId);
    if (!variant) return null;
    return {
      productId,
      variant,
      version: variant.pricing?.version ?? catalog.revision,
      // UI bound for unconfigured preview sizes. No stock promise.
      quantityLimit: variant.pricing?.quantityLimit ?? 9999,
    };
  },
};
export function lineLimit(config: ReviewConfiguration | null, id: string) {
  const size = config?.variant.sizes?.find((s) => s.id === id);
  if (!config || config.variant.availability === "unavailable" || !size?.available) return 0;
  const limit = Math.min(config.quantityLimit, size.quantityLimit ?? config.quantityLimit);
  return isQuantity(limit) &&
    isQuantity(config.quantityLimit) &&
    (size.quantityLimit === undefined || isQuantity(size.quantityLimit))
    ? limit
    : 0;
}

export interface PrintRegion {
  side: Side;
  // Explicit garment-part targets with surviving paint. Unrestricted artwork
  // is charged on its face without guessing a physical print area.
  parts?: Region[];
  // Only for future calibrated print geometry, never display pixels.
  dimensionsMm?: { width: number; height: number };
}
export function reviewSnapshot(
  project: EditorProject,
  config: ReviewConfiguration,
  lines: readonly SizeLine[],
  ink: readonly Side[],
  targets?: Record<Side, { parts: Region[] }>,
) {
  const { productId, variantId, color, material, registration } = project.garment;
  return {
    designId: project.id,
    revision: project.revision,
    catalogRevision: project.catalogRevision,
    productId,
    variantId,
    color: color ?? "black",
    material,
    registration,
    fitId: config.variant.fit?.id,
    lines: lines
      .map(({ sizeId, quantity }) => ({ sizeId, quantity }))
      .sort((a, b) => (a.sizeId < b.sizeId ? -1 : a.sizeId > b.sizeId ? 1 : 0)),
    regions: (["front", "back"] as const)
      .filter((side) => ink.includes(side))
      .map((side): PrintRegion => ({
        side,
        ...(targets?.[side].parts.length && { parts: [...new Set(targets[side].parts)].sort() }),
      })),
  };
}
export type ReviewSnapshot = ReturnType<typeof reviewSnapshot>;
export type QuoteItem = {
  kind: "garment" | "adjustment" | "printing";
  sizeId?: string;
  region?: Side | "bundle";
  basis: "order" | "piece";
  quantity: number;
  unitMinor: number;
  totalMinor: number;
};
export type ReviewQuote = ReturnType<typeof calculateQuote>;
const currencyValid = ({ currency, scale }: Pick<DisplayPrice, "currency" | "scale">) =>
  /^[A-Z]{3}$/.test(currency) && Number.isInteger(scale) && scale >= 0 && scale <= 6;
function convert(value: DisplayPrice, target: Conversion): DisplayPrice | null {
  if (
    typeof target.source !== "string" ||
    !target.source.trim() ||
    !currencyValid(target) ||
    !isQuantity(target.numerator) ||
    !isQuantity(target.denominator)
  )
    return null;
  const denominator = BigInt(target.denominator);
  const minorUnits = Number(
    (BigInt(value.minorUnits) * BigInt(target.numerator) + denominator / BigInt(2)) / denominator,
  );
  return Number.isSafeInteger(minorUnits)
    ? { minorUnits, scale: target.scale, currency: target.currency }
    : null;
}

export function calculateQuote(snapshot: ReviewSnapshot, config: ReviewConfiguration) {
  const { variant, version } = config;
  const { price, pricing } = variant;
  const items: QuoteItem[] = [];
  const warnings: ("preview" | "selection" | "pricing" | "conversion")[] = [];
  const pieces = snapshot.lines.reduce((n, line) => n + line.quantity, 0);
  const valid =
    snapshot.productId === config.productId &&
    snapshot.variantId === variant.id &&
    isQuantity(pieces) &&
    new Set(snapshot.lines.map((l) => l.sizeId)).size === snapshot.lines.length &&
    snapshot.lines.every(
      (l) => isQuantity(l.quantity) && l.quantity <= lineLimit(config, l.sizeId),
    );
  if (!valid) warnings.push("selection");
  if (variant.availability === "preview") warnings.push("preview");
  const priced =
    typeof version === "string" &&
    !!version.trim() &&
    !!price &&
    currencyValid(price) &&
    isQuantity(price.minorUnits);
  const totals = { garment: 0, adjustment: 0, printing: 0 };
  function charge(details: Omit<QuoteItem, "totalMinor">) {
    const totalMinor = details.unitMinor * details.quantity;
    if (
      !Number.isSafeInteger(details.unitMinor) ||
      !Number.isSafeInteger(totalMinor) ||
      !Number.isSafeInteger(totals[details.kind] + totalMinor)
    )
      return false;
    totals[details.kind] += totalMinor;
    items.push({ ...details, totalMinor });
    return true;
  }
  let garmentKnown = priced && valid;
  if (garmentKnown && price) {
    for (const { sizeId, quantity } of snapshot.lines) {
      const delta = pricing?.adjustments?.[sizeId] ?? 0;
      if (
        !isQuantity(price.minorUnits + delta) ||
        !charge({
          kind: "garment",
          sizeId,
          quantity,
          basis: "piece",
          unitMinor: price.minorUnits,
        }) ||
        (delta !== 0 &&
          !charge({ kind: "adjustment", sizeId, quantity, basis: "piece", unitMinor: delta }))
      )
        garmentKnown = false;
    }
  }
  const faces = new Set(snapshot.regions.map((r) => r.side));
  const regions = faces.size === 2 && pricing?.printing?.bundle ? ["bundle" as const] : [...faces];
  let printKnown = priced && valid;
  if (printKnown) {
    for (const region of regions) {
      const rule = pricing?.printing?.[region];
      if (
        !rule ||
        !["piece", "order"].includes(rule.basis) ||
        rule.minorUnits < 0 ||
        !charge({
          kind: "printing",
          region,
          basis: rule.basis,
          quantity: rule.basis === "piece" ? pieces : 1,
          unitMinor: rule.minorUnits,
        })
      )
        printKnown = false;
    }
  }
  const money = (minorUnits: number): DisplayPrice | null =>
    price && Number.isSafeInteger(minorUnits)
      ? { currency: price.currency, scale: price.scale, minorUnits }
      : null;
  const garment = garmentKnown ? money(totals.garment + totals.adjustment) : null;
  const printing = printKnown ? money(totals.printing) : null;
  const subtotal = garment && printing ? money(garment.minorUnits + printing.minorUnits) : null;
  if (!priced || (valid && !subtotal)) warnings.push("pricing");
  const converted = subtotal && pricing?.conversion ? convert(subtotal, pricing.conversion) : null;
  if (subtotal && pricing?.conversion && !converted) warnings.push("conversion");
  return {
    version,
    designId: snapshot.designId,
    revision: snapshot.revision,
    items,
    pieces,
    currency: priced ? price.currency : null,
    garment,
    printing,
    subtotal,
    converted,
    warnings,
    available: valid && variant.availability === "available",
  };
}
