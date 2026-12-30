import { unsafeAmount } from "./price-policy";
import { decodeAction, type Side } from "./bridge";
import { destinations, isDestination, safeText, technicalCopy, type Decision } from "./dialog";
import { blockedInstruction, isAbusive, normal } from "./policy";

const choice = (...values: string[]) => ({ type: "string", enum: values });
const numeric = { type: "number" };
const actions = [
  "answer",
  "guide",
  "suggest",
  "apply",
  "cancel",
  "compose",
  "transform",
  "move",
  "copy",
  "delete",
  "font",
  "undo",
  "redo",
  "save",
  "view",
  "hood",
];
export const responseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["action", "reply"],
  properties: {
    action: choice(...actions),
    reply: { type: "string" },
    tool: choice(...Object.keys(destinations)),
    fabric: choice("black", "white", "blue"),
    art: choice("crown", "dragon"),
    slogan: { type: "string" },
    side: choice("front", "back"),
    view: choice("front", "back", "both"),
    up: { type: "boolean" },
    family: choice("amiri", "inter", "alexandria", "oswald"),
    percent: numeric,
    dx: numeric,
    dy: numeric,
    degrees: numeric,
    ink: { type: "string" },
  },
};
export type AssistantAnswer = { reply: string; decision: Decision };
export function explanatory(text: string) {
  return /(?:^| )(?:how (?:to|do|can i|would i|should i)|show me how|where|why|explain|should i|what if|do not|don t|كيف|شلون|ازاي|وين|اشرح|علمني|لو |ما بدي|لا تغير|لا تحرك|شو رايك|بتنصح)(?: |$)/.test(
    normal(text),
  );
}
export function decodeAnswer(value: unknown, question: string, side: Side): AssistantAnswer | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const { action, reply, tool, family, up, view, slogan, ink } = v;
  if (
    typeof action !== "string" ||
    !actions.includes(action) ||
    typeof reply !== "string" ||
    reply.length > 480 ||
    technicalCopy(reply) ||
    unsafeAmount(reply) ||
    (typeof slogan === "string" && unsafeAmount(slogan)) ||
    !reply.trim() ||
    /[<>\u202a-\u202e\u2066-\u2069]|https?:|www\.|AIza|(?:\d[\s()+-]*){8}/iu.test(reply) ||
    [...reply].some((c) => c.charCodeAt(0) < 9) ||
    isAbusive(reply) ||
    blockedInstruction(reply)
  )
    return null;
  const only = (...keys: string[]) =>
    Object.keys(v).every((k) => k === "action" || k === "reply" || keys.includes(k));
  const result = (decision: Decision) => ({ reply, decision });
  if (action === "answer" && only()) {
    if (
      /^(?:i am an ai|i m an ai|انا ذكاء اصطناعي|انا نموذج|تمت|لقد قمت|i just|successfully)/.test(
        normal(reply),
      )
    )
      return null;
    if (
      /(?:^| )(?:done|i ve|i have|i added|i changed|i moved|i deleted|i made|i resized|has been|تم|عدلت|نفذت|حذفت|كبرت|ضفت|اضفت|حركت|غيرت|خلصت|عملتلك)(?: |$)/.test(
        normal(reply),
      )
    )
      return null;
    return result({ kind: "say", reply });
  }
  if (action === "guide" && only("tool") && isDestination(tool))
    return result({ kind: "guide", target: tool });
  if (explanatory(question) && action !== "suggest") return null;
  if (action === "transform" && only("percent", "dx", "dy", "degrees", "ink")) {
    const { percent = 0, dx = 0, dy = 0, degrees = 0 } = v;
    if (
      typeof percent !== "number" ||
      typeof dx !== "number" ||
      typeof dy !== "number" ||
      typeof degrees !== "number" ||
      ![percent, dx, dy, degrees].every(Number.isFinite) ||
      percent < -90 ||
      percent > 90 ||
      Math.abs(dx) > 887 ||
      Math.abs(dy) > 887 ||
      Math.abs(degrees) > 360 ||
      (ink !== undefined && (typeof ink !== "string" || !/^#[a-f0-9]{6}$/i.test(ink))) ||
      !(percent || dx || dy || degrees || ink)
    )
      return null;
    return result({
      kind: "selection",
      action: { op: "transform", percent, dx, dy, degrees, ink },
    });
  }
  if (
    (action === "move" || action === "copy") &&
    only("side") &&
    (v.side === "front" || v.side === "back")
  )
    return result({ kind: "selection", action: { op: action, side: v.side } });
  if (action === "delete" && only()) return result({ kind: "selection", action: { op: "delete" } });
  if (
    action === "font" &&
    only("family") &&
    (family === "amiri" || family === "inter" || family === "alexandria" || family === "oswald")
  )
    return result({ kind: "selection", action: { op: "font", family } });
  if (action === "hood" && only("up") && typeof up === "boolean")
    return result({ kind: "hood", up });
  if (action === "view" && only("view") && (view === "front" || view === "back" || view === "both"))
    return result({ kind: "command", command: { view } });
  if ((action === "save" || action === "undo" || action === "redo") && only())
    return result({ kind: "command", command: { history: action } });
  if ((action === "apply" || action === "cancel") && only())
    return result({ kind: action === "apply" ? "accept" : "cancel" });
  if ((action === "compose" || action === "suggest") && only("art", "fabric", "side", "slogan")) {
    if (
      slogan !== undefined &&
      (typeof slogan !== "string" ||
        !safeText(slogan) ||
        technicalCopy(slogan) ||
        isAbusive(slogan) ||
        blockedInstruction(slogan))
    )
      return null;
    if (v.side !== undefined && v.side !== "back" && v.side !== "front") return null;
    if (v.art !== undefined && v.art !== "crown" && v.art !== "dragon") return null;
    const intent = decodeAction(
      {
        ...(v.fabric !== undefined && { color: v.fabric }),
        ...(v.art !== undefined && { art: v.art, artSide: v.side ?? side }),
        ...(slogan !== undefined && { text: slogan, textSide: v.side ?? side }),
      },
      side,
    );
    if (intent?.kind === "edit")
      return result(
        action === "suggest"
          ? { kind: "suggest", edit: intent.changes }
          : { kind: "command", command: intent.changes },
      );
  }
  return null;
}
