import type { Side } from "../types";

export const vectorRegistration = "onyx-hoodie-svg-v1";
export const hoodieColors = ["black", "white", "blue"] as const;
export type HoodieColor = (typeof hoodieColors)[number];

const extremities = [
  "sleeve-wearer-left",
  "sleeve-wearer-right",
  "cuff-wearer-left",
  "cuff-wearer-right",
  "waistband",
] as const;
// Immutable v1 cuts. Keeping these as valid storage keys preserves old layer
// coverage on restore, duplicate, history navigation and re-export.
const originalShared = ["torso", ...extremities, "hood-wearer-right", "hood-wearer-left"] as const;
const originalFront = [...originalShared, "pocket", "hood-lining", "hood-crown"] as const;
const sharedParts = ["torso-full", "hood", ...extremities] as const;
const frontParts = [...sharedParts, "pocket"] as const;
export type Region = (typeof frontParts)[number];
export type GarmentPart = (typeof originalFront)[number] | Region;

export function logicalRegion(part: GarmentPart): Region {
  switch (part) {
    case "hood-lining":
    case "torso":
      return "torso-full";
    case "hood-crown":
    case "hood-wearer-left":
    case "hood-wearer-right":
      return "hood";
    default:
      return part;
  }
}

export function originalCuts(side: Side) {
  return side === "front" ? originalFront : originalShared;
}

export function partsForSide(side: Side): readonly Region[] {
  return side === "front" ? frontParts : sharedParts;
}

export function hasPartOnSide(part: unknown, side: Side): part is GarmentPart {
  return (
    part === "hood" ||
    part === "torso-full" ||
    originalCuts(side).some((candidate) => part === candidate)
  );
}

const mirrorPairs: Partial<Record<GarmentPart, GarmentPart>> = {
  "sleeve-wearer-left": "sleeve-wearer-right",
  "sleeve-wearer-right": "sleeve-wearer-left",
  "cuff-wearer-left": "cuff-wearer-right",
  "cuff-wearer-right": "cuff-wearer-left",
  "hood-wearer-left": "hood-wearer-right",
  "hood-wearer-right": "hood-wearer-left",
};
export const mirroredPart = (part: GarmentPart) => mirrorPairs[part] ?? part;
