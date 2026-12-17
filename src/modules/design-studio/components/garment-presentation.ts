import { useEffect, useState } from "react";
import { vectorRegistration, type HoodieColor } from "../editor/garment-parts";
import { garmentMaterialSrc } from "../editor/garment-material";
import profiles from "../editor/cotton-material.json";
import { activeResources, embeddedURL } from "../projects/active-resources";
import type { EditorProject } from "../editor/document";
import type { AvailableVariant, Side } from "../types";
import { garmentPartCopy } from "./garment-part-copy";
import { notifyStudio, resolveStudioNotice } from "./studio-toast";

const legacySwatches: Record<HoodieColor, string> = {
  black: "#222224",
  white: "#e5e4de",
  blue: "#426c91",
};

export function hoodieSwatch(color: HoodieColor, garment: EditorProject["garment"]) {
  if (garment.material === "fleece-v2" && color === "white") return "#f5f4f1";
  return garment.material ? profiles[color].swatch : legacySwatches[color];
}

// Pointer intent and keyboard focus can overlap the committed update. Share
// pending decodes only. The browser controls the lifetime of decoded images.
const decoding = new Map<string, Promise<void>>();
function decodePair(garment: EditorProject["garment"]) {
  return Promise.all(
    (["front", "back"] as const).map((side) => {
      const path = garmentMaterialSrc(side, garment);
      const src = embeddedURL(path) ?? path;
      const pending = decoding.get(src);
      if (pending) return pending;
      const image = new Image();
      image.src = src;
      const ready = image.decode().finally(() => decoding.delete(src));
      decoding.set(src, ready);
      return ready;
    }),
  );
}

export function preloadDye(color: HoodieColor, garment: EditorProject["garment"]) {
  if (color !== garment.color) void decodePair({ ...garment, color }).catch(() => {});
}

/** Present a pair together, including Undo/Redo. Discard out-of-order decodes
 * and never reuse a previous project's blob URLs after a document switch. */
export function usePresentedVariant(
  variant: AvailableVariant,
  project: EditorProject,
  locale: "ar" | "en",
): AvailableVariant {
  const { garment, id } = project;
  const resources = activeResources();
  const [ready, setReady] = useState({ garment, id, resources });
  const switching = ready.id !== id || ready.resources !== resources;
  if (switching) setReady({ garment, id, resources });
  const shown = switching ? garment : ready.garment;
  const pending = garment.color && garment.color !== shown.color;
  useEffect(() => {
    if (!pending) return;
    let active = true;
    void decodePair(garment)
      .then(() => {
        if (!active) return;
        setReady({ garment, id, resources });
        resolveStudioNotice("garment-material");
      })
      .catch(() => {
        if (active)
          notifyStudio({
            key: "garment-material",
            tone: "error",
            text:
              locale === "ar"
                ? "تعذر عرض اللون المحدد. تظهر المعاينة باللون السابق. اختر لونًا آخر أو أعد المحاولة."
                : "The selected color could not load. The preview still shows the previous color. Select another color and try again.",
          });
      });
    return () => {
      active = false;
    };
  }, [pending, garment, id, resources, locale]);
  const { color, registration } = shown;
  if (!color || registration !== vectorRegistration) return variant;
  const mockup = (side: Side) => {
    const src = garmentMaterialSrc(side, shown);
    return {
      src,
      originalSrc: src,
      width: 1774,
      height: 887,
      originalWidth: 1774,
      originalHeight: 887,
    };
  };
  return {
    ...variant,
    name: { ar: garmentPartCopy.ar.colors[color], en: garmentPartCopy.en.colors[color] },
    swatch: hoodieSwatch(color, shown),
    mockups: { front: mockup("front"), back: mockup("back") },
  };
}
