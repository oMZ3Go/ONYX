import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ImageAsset } from "../types";
import { activeResources, embeddedURL } from "../projects/active-resources";
const originals = new Map<string, Promise<void>>();
function loadOriginal(src: string) {
  let promise = originals.get(src);
  if (!promise) {
    const image = new window.Image();
    image.src = src;
    promise = image.decode().catch((error: unknown) => {
      originals.delete(src);
      throw error;
    });
    originals.set(src, promise);
  }
  return promise;
}
export function GarmentImage({
  asset,
  highResolution,
  renderedWidth,
  alt,
}: {
  asset: ImageAsset;
  highResolution: boolean;
  renderedWidth: number;
  alt: string;
}) {
  const [decoded, setDecoded] = useState<string | null>(null);
  const embedded = embeddedURL(asset.originalSrc);
  const vector = asset.originalSrc.endsWith(".svg") || asset.originalSrc.endsWith(".webp");
  const image = useRef<HTMLImageElement>(null);
  const material = vector ? (embedded ?? asset.originalSrc) : null;
  const resources = activeResources();
  const previous = useRef({ material, resources });
  useLayoutEffect(() => {
    const from = previous.current.resources === resources && previous.current.material;
    previous.current = { material, resources };
    const current = image.current;
    const host = current?.parentElement;
    if (
      !from ||
      !material ||
      from === material ||
      from.includes("/hood-workspace/") !== material.includes("/hood-workspace/") ||
      !host ||
      !current ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    // Both cuts share a pixel grid. Keep the previous dye fully opaque
    // beneath the incoming photo so the workspace never bleeds through.
    host.style.background = 'url("' + from + '") center / 100% 100% no-repeat';
    const fade = current.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      easing: "cubic-bezier(.22,.7,.25,1)",
    });
    const clear = () => host.style.removeProperty("background");
    fade.onfinish = clear;
    return () => {
      fade.onfinish = null;
      fade.cancel();
      clear();
    };
  }, [material, resources]);
  // Keep the decoded preview candidate stable while the original is in flight.
  const [previewWidth, setPreviewWidth] = useState(renderedWidth);
  if (!highResolution && previewWidth !== renderedWidth) setPreviewWidth(renderedWidth);
  useEffect(() => {
    if (vector || !highResolution || embedded) return;
    let current = true;
    void loadOriginal(asset.originalSrc)
      .then(() => {
        if (current) setDecoded(asset.originalSrc);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [asset.originalSrc, highResolution, embedded, vector]);
  const original = vector || !!embedded || decoded === asset.originalSrc;
  return (
    <Image
      ref={image}
      // A fresh element drops the responsive candidate's density correction.
      key={vector ? "registered" : original ? asset.originalSrc : asset.src}
      src={embedded ?? (original ? asset.originalSrc : asset.src)}
      width={original ? (asset.originalWidth ?? asset.width) : asset.width}
      height={original ? (asset.originalHeight ?? asset.height) : asset.height}
      unoptimized={original}
      data-resolution={original ? "original" : "preview"}
      data-light-dye={/-white\.(svg|webp)$/.test(asset.originalSrc) || undefined}
      alt={alt}
      sizes={original ? undefined : `${Math.ceil(previewWidth)}px`}
      loading="eager"
      draggable={false}
    />
  );
}
