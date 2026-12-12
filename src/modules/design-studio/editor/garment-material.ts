import type { EditorProject } from "./document";
import type { Side } from "../types";
import { vectorHoodieSrc } from "./vector-hoodie";

/** Material revisions are independent of cut registration. Existing vector
 * projects continue to resolve their own original SVGs, including offline. */
export const cottonMaterial = "cotton-v1";

export function garmentMaterialSrc(side: Side, garment: EditorProject["garment"]) {
  const color = garment.color ?? "black";
  return garment.material === cottonMaterial
    ? `/images/design-studio/hoodies/${cottonMaterial}/${side}-${color}.webp`
    : vectorHoodieSrc(side, color);
}
