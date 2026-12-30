import type { EditorController } from "../editor/controller";
import type { Edit } from "./bridge";
import { isDestination, safeText, type Language } from "./dialog";
import { blockedInstruction } from "./policy";

export function editorBrief(controller: EditorController, language: Language, offer?: Edit) {
  const { activeSide: side, selection, project, undoCount, redoCount } = controller.getSnapshot();
  const items = selection[side].map((id) => project.sides[side].objectsById[id]!);
  const first = items[0];
  return {
    language,
    side,
    fabric: project.garment.color,
    undo: undoCount > 0,
    redo: redoCount > 0,
    count: items.length,
    locked: items.some((o) => o.locked || !o.visible),
    kind: items.every((o) => o.kind === first?.kind) ? first?.kind : "mixed",
    canInk: !!first && items.every((o) => o.kind === "text" || o.kind === "shape"),
    ...(items.length === 1 &&
      first && {
        width: Math.round(first.transform.width),
        height: Math.round(first.transform.height),
        angle: Math.round(first.transform.rotationDeg),
        ink:
          first.kind === "text"
            ? first.fill
            : first.kind === "shape"
              ? first.fill?.color
              : undefined,
      }),
    offer: offer && {
      art: offer.art,
      fabric: offer.color,
      side: offer.artSide ?? offer.textSide,
      lettering: !!offer.text,
    },
  };
}
// Build an allowlisted snapshot again at the server boundary. Never relay arbitrary client fields.
export function cleanBrief(raw: unknown) {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const choice = (v: unknown, ...keys: string[]) =>
    typeof v === "string" && keys.includes(v) ? v : undefined;
  const number = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 100000 ? v : undefined;
  const fabric = (v: unknown) => choice(v, "black", "white", "blue");
  const side = (v: unknown) => (v === "back" ? ("back" as const) : ("front" as const));
  const o = b.offer as Record<string, unknown> | undefined;
  const line = (v: unknown) =>
    typeof v === "string" && v.length <= 320 && safeText(v) && !blockedInstruction(v)
      ? v
      : undefined;
  return {
    language: choice(b.language, "ar", "en"),
    activeTool:
      isDestination(b.activeTool) || b.activeTool === "element" ? b.activeTool : undefined,
    side: side(b.side),
    fabric: fabric(b.fabric),
    undo: b.undo === true,
    redo: b.redo === true,
    count: number(b.count) ?? 0,
    operations:
      b.locked || !number(b.count)
        ? []
        : [
            "transform",
            "copy",
            "move",
            "delete",
            ...(b.canInk === true ? ["ink"] : []),
            ...(b.kind === "text" && b.count === 1 ? ["font"] : []),
          ],
    locked: b.locked === true,
    kind: choice(b.kind, "text", "artwork", "image", "shape", "sticker", "mixed"),
    canInk: b.canInk === true,
    width: number(b.width),
    height: number(b.height),
    angle: number(b.angle),
    ink: typeof b.ink === "string" && /^#[a-f0-9]{6}$/i.test(b.ink) ? b.ink : undefined,
    offer: o
      ? {
          art: choice(o.art, "crown", "dragon"),
          fabric: fabric(o.fabric),
          side: side(o.side),
          lettering: o.lettering === true,
        }
      : undefined,
    previousAnswer: line(b.previousAnswer),
    previousQuestion: line(b.previousQuestion),
    creative: b.creative === true || undefined,
    style:
      typeof b.style === "string" && /^[\p{L}\p{M} -]{1,40}$/u.test(b.style)
        ? line(b.style)
        : undefined,
    clarification: line(b.clarification),
    lastEdit: choice(
      b.lastEdit,
      "transform",
      "scale",
      "ink",
      "font",
      "delete",
      "move",
      "copy",
      "compose",
      "undo",
      "redo",
    ),
    favorite: choice(
      b.favorite,
      "black",
      "white",
      "blue",
      "red",
      "gold",
      "green",
      "purple",
      "yellow",
      "pink",
      "orange",
      "grey",
      "navy",
      "turquoise",
      "brown",
      "beige",
      "silver",
      "sky blue",
    ),
    address: choice(b.address, "feminine", "masculine", "neutral"),
  };
}
