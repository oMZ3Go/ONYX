import { angle, bounds, type EditorController } from "../editor/controller";
import { loadTextFont } from "../editor/text-fonts";
import type { Side, Frame } from "./bridge";
import { normal } from "./policy";

export type SelectionAction =
  | { op: "transform"; percent: number; dx: number; dy: number; degrees: number; ink?: string }
  | { op: "delete" }
  | { op: "scale"; factor: number }
  | { op: "ink"; fill: string }
  | { op: "font"; family: "amiri" | "inter" | "oswald" | "alexandria" }
  | { op: "move" | "copy"; side: Side };
export function selectedIntent(
  text: string,
  pending: boolean,
): SelectionAction | "askFont" | "askSize" | "askColor" | null {
  const q = normal(text)
    .replace(/^(?:لو سمحت|please) /, "")
    .replace(/ (?:لو سمحت|please)$/, "");
  if (/[?؟‘’'«»“”"]/.test(text)) return null;
  if (
    /^(?:احذف|امسح|شيل|delete|remove) (?:المحدد|الطبقه المحدده|العنصر المحدد|العناصر المحدده|المحددين|هاد|هالطبقه|(?:the )?select(?:ed(?: (?:items?|layers?|objects?))?|ion)|this (?:layer|item))$/.test(
      q,
    )
  )
    return { op: "delete" };
  const resize = q.match(
    /(?:^| )(كبر(?:لي|ها|ه)?|صغر(?:لي|ها|ه)?|enlarge|shrink|grow|increase|reduce|bigger|smaller)(?: (?:it|this|by|the selection|the crown|its size|هاد|هاي|شوي|لي|بنسبه|(?:هال|ال)(?:تاج|عنصر|صوره|شكل|نص)))* (\d+)/,
  );
  const direction = q.match(
    /(?:^| )(?:ل|لل|ع|عال|ال|to the )?(يمين|يسار|شمال|فوق|تحت|right|left|up|down)(?: |$)/,
  );
  const rotate = q.match(
    /(?:^| )(?:دور(?:ها|ه)?|لف(?:ها|ه)?|rotate|turn)(?: (?:it|this|by|هاد|هاي))* (\d+)/,
  );
  if (
    !/كيف|وين|شو |how |why |what |لا |don t|do not|ما بدي/.test(q) &&
    (rotate ||
      (direction && /حرك|زح|نقل|move|nudge|shift/.test(q)) ||
      (resize && /كبرها|صغرها|كبره|صغره|كبرلي|صغرلي|increase|reduce|grow/.test(q)))
  ) {
    if (!resize && /كبر|صغر|enlarge|shrink|bigger|smaller|resize/.test(q)) return "askSize";
    const percent = resize
      ? Number(resize[2]) * (/صغر|shrink|reduce|smaller/.test(resize[1]!) ? -1 : 1)
      : 0;
    if (resize && (!/[%٪]/.test(text) || !percent || Math.abs(percent) > 90)) return "askSize";
    const step = Number(q.match(/(\d+) (?:بكسل|بيكسل|px|pixels)/)?.[1] ?? 12);
    const dir = direction?.[1] ?? "";
    const degrees = Number(rotate?.[1] ?? 0) * (/عكس|counter|anti/.test(q) ? -1 : 1);
    return {
      op: "transform",
      percent,
      dx: /يمين|right/.test(dir) ? step : /يسار|شمال|left/.test(dir) ? -step : 0,
      dy: /فوق|up/.test(dir) ? -step : /تحت|down/.test(dir) ? step : 0,
      degrees,
    };
  }
  const scale = q.match(
    /^(كبر|صغر|enlarge|shrink|make (?:it|this|the selection) (?:bigger|smaller))(?: (?:هاد|هاي|هدا|المحدد|الصوره|النص|it|this|the selection))?(?: (شوي|شويه|a bit|slightly|a little|(?:by )?\d+))?$/,
  );
  if (scale) {
    const n = scale[2]?.match(/\d+/)?.[0];
    if (n && (!/[%٪]/.test(text) || Number(n) < 1 || Number(n) > 90)) return "askSize";
    const change = n ? Number(n) / 100 : 0.1;
    return { op: "scale", factor: /صغر|shrink|smaller/.test(q) ? 1 - change : 1 + change };
  }
  const paint = q.match(
    /^(?:خلي|خليه|خليها|غير|بدل|لون|make|change|set|turn|paint|color) (?:هاد|هاي|لون(?:ه|ها| النص| الشكل| المحدد)|النص|الشكل|المحدد|it|its colou?r|the text|the shape|the selection|this|this text|the text colou?r)(?: (?:الي|to))? (ذهبي|دهبي|gold|golden|ازرق|blue|احمر|red|black|white|ابيض|اسود|[0-9a-f]{6})$/,
  );
  if (paint) {
    const swatches: Record<string, string> = {
      ذهبي: "#d4af37",
      دهبي: "#d4af37",
      gold: "#d4af37",
      golden: "#d4af37",
      ازرق: "#2368ce",
      blue: "#2368ce",
      احمر: "#d33832",
      red: "#d33832",
      black: "#000000",
      اسود: "#000000",
      white: "#ffffff",
      ابيض: "#ffffff",
    };
    return { op: "ink", fill: swatches[paint[1]!] ?? "#" + paint[1] };
  }
  if (/^(?:غير|بدل|change) (?:لونه|لونها|its colou?r)$/.test(q)) return "askColor";
  const font = q.match(
    /^(?:غير الخط|بدل الخط|change (?:the |its )?font)(?: (?:الي |ل|to )?(اميري|amiri|inter|oswald|alexandria|اسكندريه))?$/,
  );
  if (font) {
    if (!font[1]) return "askFont";
    const family = font[1] === "اميري" ? "amiri" : font[1] === "اسكندريه" ? "alexandria" : font[1];
    return { op: "font", family: family as "amiri" | "inter" | "oswald" | "alexandria" };
  }
  if (!pending) {
    const move = q.match(
      /^(حط(?:ه|ها)?|انقل(?:ه|ها)?|خلي(?:ه|ها)?|انسخ(?:ه|ها)?|move|copy|put)(?: (?:المحدد|العنصر|الصوره|النص|it|this|the selection))? (?:علي |ع|لل|ل|to (?:the )?|on (?:the )?)?(?:ال)?(ظهر|ضهر|خلف|صدر|امام|قدام|back|front)$/,
    );
    if (move)
      return {
        op: /انسخ|copy/.test(move[1]!) ? "copy" : "move",
        side: /ظهر|ضهر|خلف|back/.test(move[2]!) ? "back" : "front",
      };
  }
  return null;
}

export type Deletion = { frame: Frame; ids: string[]; name: string; expires: number };
export function selection(controller: EditorController) {
  const { activeSide: side, selection, project } = controller.getSnapshot(),
    ids = selection[side],
    doc = project.sides[side];
  const items = ids.map((id) => doc.objectsById[id]);
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    items.some((o) => !o || o.locked || !o.visible)
  )
    return;
  return { ids: [...ids], items, side, project };
}
export function proposeDeletion(
  controller: EditorController,
  frame: Frame,
  now = Date.now(),
): Deletion | undefined {
  const current = selection(controller);
  if (!current || frame.busy || current.side !== frame.activeSide) return;
  return {
    frame,
    ids: current.ids,
    name: current.items.length === 1 ? current.items[0]!.name : "",
    expires: now + 60000,
  };
}
export async function changeSelection(
  controller: EditorController,
  action: SelectionAction,
  expected: Frame,
  capture: () => Frame,
  confirm?: Deletion,
) {
  const current = selection(controller);
  const valid = () => {
    const f = capture();
    return (
      !f.busy &&
      !expected.busy &&
      expected.token === f.token &&
      f.activeSide === expected.activeSide
    );
  };
  if (!current || !valid()) return false;
  const { ids, items, project, side } = current;
  const item = items[0]!;
  try {
    if (action.op === "delete") {
      if (
        !confirm ||
        confirm.frame.token !== expected.token ||
        confirm.expires <= Date.now() ||
        ids.length !== confirm.ids.length ||
        !ids.every((id, i) => id === confirm.ids[i])
      )
        return false;
      controller.remove();
      if (ids.some((id) => controller.getSnapshot().project.sides[side].objectsById[id]))
        return false;
    } else if (action.op === "copy" || action.op === "move") {
      if (
        action.side === side ||
        !controller.placeSelection(action.op === "copy" ? "oppositeCopy" : "oppositeMove")
      )
        return false;
      const next = controller.getSnapshot().project;
      if (
        next.sides[action.side].layerOrder.length !==
        project.sides[action.side].layerOrder.length + ids.length
      )
        return false;
      if (
        action.op === "move" &&
        !ids.every(
          (id) => !next.sides[side].objectsById[id] && !!next.sides[action.side].objectsById[id],
        )
      )
        return false;
    } else if (action.op === "transform" || action.op === "scale") {
      const { dx, dy, degrees, ink } =
        action.op === "transform" ? action : { dx: 0, dy: 0, degrees: 0, ink: undefined };
      const factor = action.op === "scale" ? action.factor : 1 + action.percent / 100;
      if (
        ![factor, dx, dy, degrees].every(Number.isFinite) ||
        factor < 0.099999999 ||
        factor > 1.9 ||
        Math.abs(dx) > 887 ||
        Math.abs(dy) > 887 ||
        Math.abs(degrees) > 360 ||
        (ink !== undefined &&
          (!/^#[a-f0-9]{6}$/i.test(ink) ||
            items.some((o) => o?.kind !== "text" && o?.kind !== "shape")))
      )
        return false;
      const { centerX, centerY } = bounds(items.map((o) => o!.transform));
      const rad = (degrees * Math.PI) / 180,
        cos = Math.cos(rad),
        sin = Math.sin(rad);
      const transforms = Object.fromEntries(
        items.map((o) => {
          const { id, transform: t } = o!,
            x = (t.centerX - centerX) * factor,
            y = (t.centerY - centerY) * factor;
          return [
            id,
            {
              ...t,
              width: t.width * factor,
              height: t.height * factor,
              rotationDeg: angle(t.rotationDeg + degrees),
              centerX: centerX + x * cos - y * sin + dx,
              centerY: centerY + x * sin + y * cos + dy,
            },
          ];
        }),
      );
      controller.transforms(side, transforms, {}, ink);
      const result = controller.getSnapshot().project.sides[side].objectsById;
      if (
        !ids.every((id) => {
          const o = result[id]!,
            expected = transforms[id]!;
          return (
            (!ink ||
              (o.kind === "text" ? o.fill : o.kind === "shape" ? o.fill?.color : null) === ink) &&
            (["centerX", "centerY", "rotationDeg", "width", "height"] as const).every(
              (k) => Math.abs(o.transform[k] - expected[k]) < 0.001,
            )
          );
        })
      )
        return false;
    } else if (action.op === "ink" && /^#[a-f0-9]{6}$/i.test(action.fill)) {
      controller.setSelectionInk(action.fill);
      if (
        !ids.every((id) => {
          const next = controller.getSnapshot().project.sides[side].objectsById[id];
          return (
            (next?.kind === "text"
              ? next.fill
              : next?.kind === "shape"
                ? next.fill?.color
                : null) === action.fill
          );
        })
      )
        return false;
    } else if (
      action.op === "font" &&
      ids.length === 1 &&
      item.kind === "text" &&
      ["inter", "oswald", "alexandria", "amiri"].includes(action.family)
    ) {
      if (/[\u0600-\u06ff]/.test(item.text) && ["inter", "oswald"].includes(action.family))
        return false;
      await loadTextFont(action.family, "normal", item.text);
      if (!valid()) return false;
      controller.updateText(item.id, { fontId: action.family, style: "normal", weight: 400 });
    } else return false;
    return controller.getSnapshot().project.revision === project.revision + 1;
  } catch {
    return false;
  }
}
