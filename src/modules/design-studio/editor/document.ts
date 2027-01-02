import type { Side } from "../types";
import type { ImageEdit } from "./image-model";
import type { GarmentPart, HoodieColor, vectorRegistration } from "./garment-parts";
import type { cottonMaterial, fleeceMaterial } from "./garment-material";
import type { ShapeSpec, StickerSpec } from "./vector-model";
export type { ShapeObject, StickerObject } from "./vector-model";

export const documentNumberLimit = 10_000_000;

/** A random project identity also works in a non-secure local preview. */
export function projectId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return (
    "project-" +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export interface RevisionRef {
  readonly id: string;
  readonly revision: string;
}
/** Preview pixels are registration coordinates, never physical print dimensions. */
export type DesignSpace =
  | {
      readonly unit: "preview-px";
      readonly width: number;
      readonly height: number;
      readonly mockup: RevisionRef;
    }
  | {
      readonly unit: "mm";
      readonly width: number;
      readonly height: number;
      readonly calibration: RevisionRef;
    };
export interface Transform {
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  readonly rotationDeg: number;
  readonly flipX: boolean;
  readonly flipY: boolean;
}
export interface RightsSnapshot {
  readonly status: "unverified" | "provisional" | "approved";
  readonly commercialUse: boolean;
  readonly attribution: string | null;
}
export const currentWrapMapping = "black-hoodie-edges-v4";
export interface WrapSetting {
  readonly mapping:
    | "black-hoodie-body-v1"
    | "black-hoodie-edges-v2"
    | "black-hoodie-edges-v3"
    | typeof currentWrapMapping;
  readonly sourceSide: Side;
}
export interface TextTypography {
  readonly noFill?: boolean;
  readonly layoutWidth: number;
  /** Visual percentages in local axes. Earlier documents omit both (100%). */
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly letterSpacing: number;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly stroke: {
    readonly alignment?: import("./stroke").StrokeAlignment;
    readonly color: string;
    readonly width: number;
  } | null;
  readonly shadow: {
    readonly color: string;
    readonly opacity: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly blur: number;
  } | null;
}
interface ObjectBase {
  readonly garmentPart?: GarmentPart;
  readonly id: string;
  readonly name: string;
  readonly customName?: true;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly transform: Transform;
}
export type DesignObject = ObjectBase &
  (
    | ((ShapeSpec | StickerSpec) & { readonly seamWrap?: WrapSetting })
    | {
        readonly kind: "artwork";
        readonly crop?: import("./image-model").Crop;
        readonly imageEdit?: ImageEdit;
        readonly artwork: RevisionRef;
        readonly assetId: string;
        readonly sourceAssetId?: string;
        readonly rights: RightsSnapshot;
        /** Absence is the ordinary, independent side behavior of earlier v2 projects. */
        readonly seamWrap?: WrapSetting;
      }
    | {
        readonly kind: "image";
        readonly imageEdit?: ImageEdit;
        readonly seamWrap?: WrapSetting;
        readonly assetId: string;
        readonly sourceAssetId?: string;
        readonly crop: {
          readonly x: number;
          readonly y: number;
          readonly width: number;
          readonly height: number;
        };
      }
    | {
        readonly kind: "text";
        readonly text: string;
        readonly fontId: string;
        readonly fontSize: number;
        readonly weight: number;
        readonly style: "normal" | "italic";
        readonly lineHeight: number;
        readonly align: "left" | "center" | "right";
        readonly direction: "auto" | "ltr" | "rtl";
        readonly language: string;
        readonly fill: string;
        readonly typography?: TextTypography;
        readonly seamWrap?: WrapSetting;
      }
  );
export type TextObject = Extract<DesignObject, { kind: "text" }>;
export interface AssetRecord {
  readonly id: string;
  readonly sha256: string;
  readonly mime: "image/png" | "image/jpeg" | "image/webp" | "font/woff2";
  readonly byteLength: number;
  readonly pixels: { readonly width: number; readonly height: number } | null;
  readonly source:
    { readonly kind: "catalog"; readonly ref: RevisionRef } | { readonly kind: "local" };
}
export interface FontRecord {
  readonly id: string;
  readonly assetId: string;
  readonly family: string;
  readonly version: string;
  readonly license: string;
  readonly redistributable: boolean;
}
export interface SideDocument {
  readonly space: DesignSpace;
  readonly objectsById: Readonly<Record<string, DesignObject>>;
  /** Back to front, every object exactly once. */
  readonly layerOrder: readonly string[];
}
export interface SizeLine {
  readonly sizeId: string;
  readonly quantity: number;
}
export interface EditorProject {
  readonly schemaVersion: 2;
  readonly id: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly catalogRevision: string;
  readonly garment: {
    readonly productId: string;
    readonly variantId: string;
    readonly sizeId: string | null;
    readonly registration?: typeof vectorRegistration;
    readonly material?: typeof cottonMaterial | typeof fleeceMaterial;
    readonly color?: HoodieColor;
  };
  /** Independent of artwork history. Earlier documents imply one item. */
  readonly review?: { readonly quantity: number; readonly otherSizes?: readonly SizeLine[] };
  readonly sides: Readonly<Record<Side, SideDocument>>;
  readonly assets: Readonly<Record<string, AssetRecord>>;
  readonly fonts: Readonly<Record<string, FontRecord>>;
  readonly productionSpecRef: RevisionRef | null;
}
