import { hoodTarget } from "../editor/hood-view";
import { bounds, type EditorController } from "../editor/controller";
import type { DesignObject } from "../editor/document";
import { vectorRegistration } from "../editor/garment-parts";
import { garmentPartClip } from "../editor/vector-hoodie";
import { closestWeight, loadTextFont, studioFont } from "../editor/text-fonts";
import { defaultTextSettings, textSettings, type TextSettings } from "../editor/text-model";
import { shapeCatalog, stickerCatalog, type ShapeType } from "../editor/vector-catalog";
import { normal } from "./policy";
import { changeSelection, type SelectionAction } from "./selection";
import type { Frame, Side } from "./bridge";
import type { Language } from "./dialog";

export type Creation =
  | { kind: "text"; text: string }
  | { kind: "shape"; type: ShapeType }
  | { kind: "sticker" | "upload" | "artwork"; id: string };
export type LayerEdit = {
  create?: Creation;
  op?: "select" | "delete" | "duplicate";
  transfer?: { op: "move" | "copy"; side: Side };
  transform?: Extract<SelectionAction, { op: "transform" }>;
  ink?: string;
  wording?: string;
  font?: string;
  bold?: boolean;
  fontSize?: number;
  opacity?: number;
  visible?: boolean;
  order?: "front" | "back" | "forward" | "backward";
  align?: "x" | "y" | "both" | "left" | "right" | "top" | "bottom";
};
export type Target = { side: Side; ids: string[] };
export type Plan = Target & { edit: LayerEdit; label: string };
export type Query = { q: string; name?: string; side?: Side; edit: LayerEdit };
export type Result = { plan: Plan } | { issue: string; choices?: Plan[] };
export const has = (q: string, word: string) => (" " + q + " ").includes(" " + normal(word) + " ");
const aliases: Record<string, string[]> = {
  "broken-heart": ["broken heart", "قلب مكسور"],
  "split-bolt": ["bolt", "lightning", "برق"],
  afterburn: ["flame", "لهب"],
  wayfinder: ["compass", "بوصله"],
  ellipse: ["oval", "بيضاوي"],
  circle: ["دائره", "دايره"],
  heart: ["قلب"],
  star: ["نجمه", "نجم"],
  "rounded-rectangle": ["rounded rectangle", "مستطيل دائري"],
};
export function catalogMatch(q: string, controller: EditorController): Creation | undefined {
  const match = (id: string, name: { ar: string; en: string }) =>
    [name.ar, name.en, id, ...(aliases[id] ?? [])].some(
      (n) => has(q, n) || has(q, "ال" + n) || has(q, "هال" + n),
    );
  const sticker = stickerCatalog.find((s) => match(s.id, s.name));
  if (sticker) return { kind: "sticker", id: sticker.id };
  if (/ملصق|ستيكر|ستكر|\bsticker/.test(q)) return;
  const shape = [...shapeCatalog].reverse().find((s) => match(s.type, s.name));
  if (shape) return { kind: "shape", type: shape.type };
  const art = controller.availableArtworks.find((a) => a.active && match(a.id, a.name));
  if (art) return { kind: "artwork", id: art.id };
}
export function ordinal(q: string, n: number) {
  if (/(?:^| )(?:ال)?(?:اول[ي]?|اولانيه?|first|1st)(?: |$)/.test(q)) return 0;
  if (/(?:^| )(?:ال)?(?:ثانيه?|تانيه?|second|2nd)(?: |$)/.test(q)) return 1;
  if (/(?:^| )(?:ال)?(?:ثالثه?|تالته?|third|3rd)(?: |$)/.test(q)) return 2;
  if (/(?:^| )(?:ال)?(?:اخيره?|اخر|last)(?: |$)/.test(q)) return n - 1;
  const number =
    q.match(/(?:number|رقم|layer|الطبقه) (\d+)(?: |$)/)?.[1] ?? q.match(/^(\d+)$/)?.[1];
  return number ? Number(number) - 1 : undefined;
}
function byKind(q: string, controller: EditorController) {
  const spec = catalogMatch(q.replace(/(?:غير|بدل) الخط|بخط/g, ""), controller);
  if (spec?.kind === "shape" && spec.type !== "line")
    return (o: DesignObject) => o.kind === "shape" && o.geometry.type === spec.type;
  if (spec?.kind === "sticker")
    return (o: DesignObject) => o.kind === "sticker" && o.sticker.id === spec.id;
  if (spec?.kind === "artwork")
    return (o: DesignObject) => o.kind === "artwork" && o.artwork.id === spec.id;
  if (
    /(?:^| )(?:هال|ال|لل)?(?:نص|نصوص|عباره|كتابه|كلمه|text|texts|lettering|slogan)(?: |$)/.test(q)
  )
    return (o: DesignObject) => o.kind === "text";
  if (/ملصق|ستيكر|ستكر|\bstickers?\b/.test(q)) return (o: DesignObject) => o.kind === "sticker";
  if (/شكل|اشكال|\bshapes?\b/.test(q)) return (o: DesignObject) => o.kind === "shape";
  if (/(?:^| )(?:هال|ال)?(?:خط|line)(?: |$)/.test(q) && !/غير|بدل|خط النص/.test(q))
    return (o: DesignObject) => o.kind === "shape" && o.geometry.type === "line";
  if (
    /(?:^| )(?:هال|ال)?(?:لوغو|لوجو|شعار|logo|صور|صوره|image|photo|picture|artwork|رسمه|صورتي)(?: |$)/.test(
      q,
    )
  )
    return (o: DesignObject) => o.kind === "artwork" || o.kind === "image";
}
export function resolve(
  controller: EditorController,
  { q, edit, name, side }: Query,
  lang: Language,
  last?: Target,
): Result {
  const { activeSide, selection, project } = controller.getSnapshot();
  const ar = lang === "ar";
  const face = side ?? activeSide;
  const doc = project.sides[face];
  if (edit.create) return { plan: { ids: [], side: face, edit, label: "" } };
  const objects = doc.layerOrder.map((id) => doc.objectsById[id]!);
  const viaName = /اسمها|اسمه |named |called /.test(q);
  const typography = !!edit.font || edit.fontSize !== undefined || edit.bold !== undefined;
  const named = objects.filter((o) =>
    name !== undefined
      ? o.name === name || (o.kind === "text" && o.text === name)
      : !typography &&
        o.name.length > 1 &&
        has(q, o.name) &&
        (viaName ||
          !/^(?:it|this|the|right|left|blue|red|text|layer|shape|selected|selection|النص|اليمين|اليسار|هاد|هاي|العنصر|المحدد)$/.test(
            normal(o.name),
          )),
  );
  const group = /(?:^| )(?:كل|الكل|جميع|كلهن|كلهم|all|everything|both)(?: |$)/.test(q);
  const kind = typography ? (o: DesignObject) => o.kind === "text" : byKind(q, controller);
  const position = q.match(
    /(?:^| )(leftmost|rightmost|topmost|bottommost|العلوي.?|السفلي.?|اليمين[يه]|اليسار[يه]|(?:الي|يلي|اللي) (?:علي |ع)?(?:ال)?(?:يمين|يسار|فوق|تحت))(?: |$)/,
  )?.[1];
  const explicit = !!name || viaName;
  const selected = selection[face].length
    ? selection[face]
    : last?.side === face && !/محدد|selected|selection/.test(q)
      ? last.ids
      : [];
  let list =
    explicit || (named.length && !group)
      ? named
      : kind
        ? objects.filter(kind)
        : group || position || ordinal(q, objects.length) !== undefined
          ? objects
          : objects.filter((o) => selected.includes(o.id));
  if (typography) list = list.filter((o) => o.kind === "text");
  if (
    (typography || (kind && !!edit.ink)) &&
    !group &&
    !position &&
    !explicit &&
    ordinal(q, list.length) === undefined &&
    list.length > 1
  ) {
    const matching = list.filter((o) => selected.includes(o.id));
    if (matching.length === 1) list = matching;
  }
  if (!list.length && typography)
    return {
      issue: ar
        ? "أي نص بدك نغيّر خطّه؟ حدّد طبقة نص أو اكتب عبارة جديدة."
        : "Which text should use that font? Select a text layer or add some text.",
    };
  if (
    !kind &&
    !explicit &&
    !named.length &&
    !group &&
    !position &&
    ordinal(q, objects.length) === undefined &&
    /(?:layer|طبقه) (?!المحدده|يلي|اللي|رقم|selected|up|down|to |by |right|left|blue|red|on |forward|backward|to$)[a-z\u0621-\u064a]+/.test(
      q,
    ) &&
    !/المحدد|selected/.test(q)
  )
    list = [];
  if (position && list.length) {
    const value = (o: DesignObject) =>
      /top|علوي/.test(position)
        ? -doc.layerOrder.indexOf(o.id)
        : /bottom|سفلي/.test(position)
          ? doc.layerOrder.indexOf(o.id)
          : /فوق|تحت/.test(position)
            ? o.transform.centerY * (/فوق/.test(position) ? 1 : -1)
            : o.transform.centerX * (/left|يسار/.test(position) ? 1 : -1);
    const min = Math.min(...list.map(value));
    list = list.filter((o) => value(o) === min);
  }
  const i = ordinal(q, list.length);
  if (i !== undefined) list = list.slice(i, i + 1);
  if (!list.length)
    return {
      issue: ar
        ? "ما لقيت العنصر بهالجهة، فيك تحدّده من الطبقات؟"
        : "I couldn’t find it on this side. Can you select it in Layers?",
    };
  const make = (items: DesignObject[]): Plan => ({
    side: face,
    edit,
    ids: items.map((o) => o.id),
    label: items
      .slice(0, 3)
      .map(
        (o) =>
          o.name.slice(0, 32) +
          (ar ? " · طبقة " : " · Layer ") +
          (doc.layerOrder.indexOf(o.id) + 1),
      )
      .join(" · "),
  });
  if (!group && list.length > 1 && (kind || explicit || named.length || position)) {
    const choices = list.map((o) => make([o]));
    const names = choices
      .slice(0, 4)
      .map((c, j) => "\n" + (j + 1) + ") " + c.label)
      .join("");
    return { issue: (ar ? "أي طبقة تقصد؟ " : "Which layer? ") + names, choices };
  }
  if (edit.op !== "select" && list.some((o) => o.locked))
    return {
      issue: ar
        ? "في طبقة مقفلة، فكّ قفلها من الطبقات أول شي."
        : "Unlock the layer in Layers first.",
    };
  if (
    edit.font &&
    Object.keys(edit).length === 1 &&
    list.every((o) => o.kind === "text" && o.fontId === edit.font)
  )
    return { issue: ar ? "هالخط مطبّق على النص أصلًا." : "That font is already applied." };
  return { plan: make(list) };
}
export function fromSelection(action: SelectionAction): LayerEdit {
  switch (action.op) {
    case "scale":
      return {
        transform: {
          op: "transform",
          percent: (action.factor - 1) * 100,
          dx: 0,
          dy: 0,
          degrees: 0,
        },
      };
    case "transform":
      return { transform: action };
    case "move":
    case "copy":
      return { transfer: action };
    case "ink":
      return { ink: action.fill };
    case "font":
      return { font: action.family };
    case "delete":
      return { op: "delete" };
  }
}
function inside(controller: EditorController, side: Side, items: DesignObject[]) {
  const { project } = controller.getSnapshot();
  const { space } = project.sides[side];
  const ctx =
    project.garment.registration === vectorRegistration && typeof Path2D !== "undefined"
      ? document.createElement("canvas").getContext("2d")
      : null;
  return items.every((o) => {
    const b = bounds([o.transform]);
    return (
      o.transform.width >= 1 &&
      o.transform.height >= 1 &&
      b.left >= 0 &&
      b.top >= 0 &&
      b.right <= space.width &&
      b.bottom <= space.height &&
      (!ctx ||
        ctx.isPointInPath(
          garmentPartClip(side, o.garmentPart),
          o.transform.centerX,
          o.transform.centerY,
        ))
    );
  });
}
async function typography(edit: LayerEdit, base: TextSettings) {
  const text = edit.wording ?? base.text;
  const font = studioFont(edit.font ?? base.fontId);
  if (edit.font && /\p{Script=Arabic}/u.test(text) && !font.languages.includes("ar")) throw Error();
  const values: TextSettings = {
    ...base,
    text,
    fontId: font.id,
    style: font.italic ? base.style : "normal",
    weight: closestWeight(font, edit.bold === undefined ? base.weight : edit.bold ? 700 : 400),
    fontSize: edit.fontSize ?? base.fontSize,
    fill: edit.ink ?? base.fill,
  };
  await loadTextFont(values.fontId, values.style, values.text);
  return values;
}
export async function executePlan(
  controller: EditorController,
  plan: Plan,
  expected: Frame,
  capture: () => Frame,
  signal: AbortSignal,
  confirmation?: { plan: Plan; expires: number },
) {
  const { side, ids, edit: e } = plan;
  const valid = () =>
    !signal.aborted && !expected.busy && !capture().busy && capture().token === expected.token;
  if (!valid()) return false;
  // A single, explicit ink change to transparent catalog art uses the
  // editor's local worker, original-source retention, preflight and history.
  const layer =
    ids.length === 1
      ? controller.getSnapshot().project.sides[side].objectsById[ids[0]!]
      : undefined;
  if (
    layer?.kind === "artwork" &&
    layer.visible &&
    !layer.locked &&
    e.ink &&
    Object.keys(e).length === 1
  ) {
    const [{ PixelSession }, { initial }] = await Promise.all([
      import("../pixels/session"),
      import("../pixels/process"),
    ]);
    if (!valid()) return false;
    const before = controller.getSnapshot();
    if (
      before.activeSide !== side ||
      before.selection[side].length !== 1 ||
      before.selection[side][0] !== layer.id
    )
      controller.select(side, [layer.id]);
    const session = new PixelSession(controller, layer.id);
    const stop = () => session.dispose();
    signal.addEventListener("abort", stop, { once: true });
    try {
      const info = await session.open();
      if (!info.alpha || signal.aborted) return false;
      await session.apply({
        ...initial,
        key: {
          x: 0,
          y: 0,
          color: "#808080",
          connected: false,
          tolerance: 128,
          softness: 0,
          spill: 0,
          solid: true,
          replace: e.ink,
        },
      });
      const after = controller.getSnapshot().project.sides[side].objectsById[layer.id];
      return after?.kind === "artwork" && after.assetId !== layer.assetId;
    } finally {
      signal.removeEventListener("abort", stop);
      session.dispose();
    }
  }
  if (e.op === "select") {
    if (
      !ids.length ||
      ids.some((id) => !controller.getSnapshot().project.sides[side].objectsById[id])
    )
      return false;
    if (controller.getSnapshot().view !== "both") controller.setView(side);
    controller.select(side, ids);
    return (
      controller.getSnapshot().activeSide === side &&
      controller.getSnapshot().selection[side].join() === ids.join()
    );
  }
  if (
    e.op === "delete" &&
    (!confirmation || confirmation.plan !== plan || confirmation.expires <= Date.now())
  )
    return false;
  try {
    return await controller.transaction(side, ids, valid, async (draft) => {
      const state = () => draft.getSnapshot();
      const items = () =>
        state().selection[side].map((id) => state().project.sides[side].objectsById[id]!);
      const create = e.create;
      if (create) {
        const part = hoodTarget(side, state().project);
        if (create.kind === "text") {
          const values = await typography(e, {
            ...defaultTextSettings(/\p{Script=Arabic}/u.test(create.text) ? "ar" : "en"),
            text: create.text,
            layoutWidth: 360,
            fill: state().project.garment.color === "white" ? "#192d40" : "#ffffff",
          });
          if (!valid()) return false;
          draft.addText(side, values, part);
        } else if (create.kind === "shape") draft.addShape(side, create.type, { ink: e.ink }, part);
        else if (create.kind === "sticker") draft.addSticker(side, create.id, undefined, part);
        else if (create.kind === "upload") draft.addUpload(side, create.id, part);
        else draft.add(side, create.id, part);
      }
      let targets = items();
      if (!targets.length || targets.some((o) => o.locked || (!o.visible && e.visible !== true)))
        return false;
      if (e.op === "delete") {
        draft.remove();
        return ids.every((id) => !state().project.sides[side].objectsById[id]);
      }
      if (e.visible) for (const o of targets) if (!o.visible) draft.flag(o.id, "visible");
      if (e.op === "duplicate") {
        draft.duplicate();
        targets = items();
        if (targets.length !== ids.length || targets.some((o) => ids.includes(o.id))) return false;
      }
      if (!create || create.kind !== "text") {
        if (e.font || e.wording || e.fontSize !== undefined || e.bold !== undefined) {
          for (const o of targets) {
            if (o.kind !== "text") return false;
            const values = await typography(e, textSettings(o));
            if (!valid()) return false;
            draft.select(side, [o.id]);
            draft.updateText(o.id, values);
          }
        }
        if (e.ink && create?.kind !== "shape") {
          for (const o of targets) {
            draft.select(side, [o.id]);
            if (o.kind === "sticker" && o.colors.length === 1) draft.updateSticker(o.id, [e.ink]);
            else if (o.kind === "shape" && o.geometry.type === "line" && o.stroke)
              draft.updateShape(o.id, { stroke: { ...o.stroke, color: e.ink } });
            else if (o.kind === "text" && o.typography?.noFill && o.typography.stroke)
              draft.updateText(o.id, { stroke: { ...o.typography.stroke, color: e.ink } });
            else if (o.kind === "shape" || o.kind === "text") draft.setSelectionInk(e.ink);
            else return false;
          }
        }
      }
      if (e.opacity !== undefined) {
        if (!Number.isFinite(e.opacity) || e.opacity < 0 || e.opacity > 1) return false;
        for (const o of targets) {
          draft.select(side, [o.id]);
          draft.setOpacity(e.opacity);
        }
      }
      draft.select(
        side,
        targets.map((o) => o.id),
      );
      if (e.transform) {
        const snap = () => ({ activeSide: side, busy: !valid(), token: String(draft.actionEpoch) });
        if (!(await changeSelection(draft, e.transform, snap(), snap))) return false;
      }
      if (e.align) {
        if (e.align === "x" || e.align === "y" || e.align === "both")
          draft.centerSelection(e.align);
        else if (targets.length > 1) draft.align(e.align);
        else {
          const o = items()[0]!,
            b = bounds([o.transform]),
            space = state().project.sides[side].space;
          const x =
            e.align === "left"
              ? space.width * 0.365 - b.left
              : e.align === "right"
                ? space.width * 0.635 - b.right
                : 0;
          const y =
            e.align === "top"
              ? space.height * 0.29 - b.top
              : e.align === "bottom"
                ? space.height * 0.85 - b.bottom
                : 0;
          draft.transforms(side, {
            [o.id]: {
              ...o.transform,
              centerX: o.transform.centerX + x,
              centerY: o.transform.centerY + y,
            },
          });
        }
      }
      if (e.order) {
        if (e.order === "back" || e.order === "front") draft.order(e.order);
        else draft.stepOrder(e.order);
      }
      if (e.visible === false) for (const o of targets) draft.flag(o.id, "visible");
      if (
        e.transfer &&
        (e.transfer.side === side ||
          !draft.placeSelection(e.transfer.op === "move" ? "oppositeMove" : "oppositeCopy"))
      )
        return false;
      const end = state(),
        face = end.activeSide,
        final = end.selection[face].map((id) => end.project.sides[face].objectsById[id]!);
      return (
        final.length === targets.length &&
        face === (e.transfer?.side ?? side) &&
        (!create ||
          create.kind !== "upload" ||
          controller.uploads.getSnapshot().some((a) => a.record.id === create.id)) &&
        (!(
          create ||
          e.transform ||
          e.align ||
          e.transfer ||
          e.op === "duplicate" ||
          e.wording ||
          e.fontSize
        ) ||
          inside(draft, face, final))
      );
    });
  } catch {
    return false;
  }
}
