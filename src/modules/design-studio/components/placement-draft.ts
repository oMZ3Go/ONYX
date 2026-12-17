import { textLimits, type TextSettings } from "../editor/text-model";
import type { ShapeType } from "../editor/vector-catalog";
import type { ShapeCreationPaint } from "../editor/vector-model";
import type { Side, StudioCopy } from "../types";
import type { EditorController } from "../editor/controller";
import type { ImageDraft } from "../editor/image-model";
import type { GarmentPart } from "../editor/garment-parts";

export type VectorInspection =
  | ({ kind: "shape"; type: ShapeType } & ShapeCreationPaint)
  | { kind: "sticker"; id: string; colors?: readonly string[] };

export type PlacementDraft = (
  | VectorInspection
  | { kind: "artwork"; id: string; edit?: ImageDraft }
  | { kind: "upload"; id: string; edit?: ImageDraft }
  | { kind: "text"; settings: TextSettings }
) & { garmentPart?: GarmentPart };

export type PlaceDraft = (
  draft: PlacementDraft,
  side: Side,
  activation?: { currentTarget: HTMLButtonElement; timeStamp: number },
) => string | null;

export function insertDraft(controller: EditorController, draft: PlacementDraft, side: Side) {
  switch (draft.kind) {
    case "artwork":
      return controller.add(side, draft.id, draft.garmentPart, draft.edit);
    case "upload":
      return controller.addUpload(side, draft.id, draft.garmentPart, draft.edit);
    case "shape":
      return controller.addShape(side, draft.type, draft, draft.garmentPart);
    case "sticker":
      return controller.addSticker(side, draft.id, draft.colors, draft.garmentPart);
    case "text":
      return controller.addText(side, draft.settings, draft.garmentPart);
  }
}

export function placementFailure(draft: PlacementDraft, error: unknown, copy: StudioCopy) {
  if (draft.kind === "text" && draft.settings.text.split(/\r\n?|\n/u).length > textLimits.lines)
    return copy.editor.tooManyLines.replace("{count}", String(textLimits.lines));
  if (error instanceof Error) {
    switch (error.message) {
      case "Vector object budget":
        return copy.editor.vectorLimit;
      case "Text object budget":
        return copy.editor.textLimit;
      case "Text layout exceeds height budget":
        return copy.editor.textHeightLimit;
      case "Font is not ready":
        return copy.textEditing.fontError;
      case "Image unavailable":
        return copy.editor.imageUnavailable;
    }
  }
  return draft.kind === "text" ? copy.textEditing.invalid : copy.editor.invalid;
}
