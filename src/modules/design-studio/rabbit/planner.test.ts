import { interpretEdit } from "./intent";
import { unsafeAmount } from "./price-policy";
import { it, expect, vi } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createEditorProject } from "../editor/migration";
import { EditorController } from "../editor/controller";
import { studioBridge } from "./host";
import { planTurn, type Conversation } from "./planner";
import { executePlan } from "./layers";
import { loadPreferences, recall, savePreferences, type Preferences } from "./preferences";
import { decodeAnswer } from "./contract";

function setup() {
  let id = 0;
  const controller = new EditorController(
    createEditorProject(catalog, "onyx-hoodie", "hoodie-black", {
      id: "test",
      now: "2026-11-22T00:00:00.000Z",
    }),
    catalog,
    undefined,
    () => "object-" + ++id,
  );
  const { capture } = studioBridge(controller, () => false);
  let dialogue: Conversation = {};
  const turn = (text: string, p: Preferences = {}) => {
    const result = planTurn(text, controller, capture(), { recent: [] }, p, dialogue, "ar");
    dialogue = result.dialogue;
    return result;
  };
  const run = async (text: string) => {
    const { decision } = turn(text);
    expect(decision, text).toHaveProperty("kind", "plan");
    if (decision.kind !== "plan") throw Error();
    const old = capture();
    return executePlan(controller, decision.plan, old, capture, new AbortController().signal);
  };
  return { controller, turn, run, capture };
}
it.each([
  ["شو اسمك", "say"],
  ["البس طاقيتك", "hood"],
  ["مين هم مسؤولي onyx", "say"],
  ["مرحبا", "say"],
  ["كيفك معلم شو أخبارك", "say"],
  ["كيف ارفع صورة", "guide"],
  ["تراجع", "command"],
  ["رجّعها", "command"],
  ["لا تحذف العنصر", "say"],
  ["كيف بلون النص", "guide"],
  ["can I delete a layer?", "say"],
  ["Can you add shapes?", "say"],
  ["مين أسس أونيكس؟", "say"],
  ["شو لوني المفضّل؟", "say"],
  ["البس الطاقية", "hood"],
  ["شيل الطاقية", "hood"],
  ["How do I add text?", "guide"],
  ["اكتب لوني المفضل أحمر", "plan"],
  ["حطلي نص واكتب فيه اهلين معلم", "plan"],
  ["ضيف دائرة", "plan"],
  ["ارسم نجمة", "plan"],
  ["add a blue heart", "plan"],
  ["add a lightning sticker", "plan"],
  ["add a crown to the front", "plan"],
  ["change hoodie color to blue", "command"],
  ["upload my picture", "guide"],
])("routes %s without generation", (text, kind) => {
  const t = setup().turn(text);
  expect(t.external).not.toBe(true);
  expect(t.decision.kind).toBe(kind);
});
it("separates precise payloads, corrections, language, forgetting and followups", () => {
  const { turn } = setup();
  expect(turn("حطلي نص واكتب فيه اهلين معلم").decision).toMatchObject({
    plan: { edit: { create: { text: "اهلين معلم" } } },
  });
  expect(turn("اكتب لوني المفضل أحمر").decision).toMatchObject({
    plan: { edit: { create: { text: "لوني المفضل أحمر" } } },
  });
  expect(turn('Add text "Never  give up!" in red on the front').decision).toMatchObject({
    plan: { side: "front", edit: { ink: "#d33832", create: { text: "Never  give up!" } } },
  });
  expect(turn("شو لوني المفضل؟").decision).toMatchObject({ reply: expect.stringContaining("؟") });
  const blue = turn("تذكّر إنو بحب الأزرق").preferences;
  expect(blue).toEqual({ color: "blue" });
  const red = turn("Actually, my favorite color is red", blue).preferences;
  expect(red).toEqual({ color: "red" });
  expect(turn("مين هم مسؤولي onyx").decision).toMatchObject({
    reply: expect.stringContaining("MZ"),
  });
  expect(turn("البس طاقيتك").decision).toMatchObject({ up: true });
  expect(turn("اشلحها").decision).toMatchObject({ up: false });
  expect(turn("انسَ لوني المفضّل", red).preferences).toEqual({});
  expect(turn("ناديني سامر").preferences).toEqual({ name: "سامر" });
  expect(turn("my design style is retro").preferences).toEqual({ style: "retro" });
  expect(turn("forget everything").decision).toEqual({ kind: "clear", scope: "memory" });
  expect(turn("how should I balance brutalist writing with botanical motifs?").external).toBe(true);
});
it("does not save arbitrary or private fields or accept provider notices", () => {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    setItem: (k: string, v: string) => map.set(k, v),
    getItem: (k: string) => map.get(k),
    removeItem: (k: string) => map.delete(k),
  });
  try {
    expect(
      savePreferences({
        style: "password foo",
        name: "123",
        color: "purple",
        extra: "file",
      } as Preferences),
    ).toBe(true);
    expect(loadPreferences()).toEqual({ color: "purple" });
    expect(recall("my name is foo@example.com", {}, "en")?.update).toBeUndefined();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw Error();
      },
    });
    expect(savePreferences({ color: "red" })).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
  for (const reply of [
    "Gemini 3",
    "Using local mode",
    "Network error",
    "تم تغيير التصميم",
    "I changed it.",
  ])
    expect(decodeAnswer({ action: "answer", reply }, "help", "back")).toBeNull();
});
it("commits compound changes once, binds duplicates, refuses stale or partial edits", async () => {
  const { controller: c, turn, run, capture } = setup();
  const doc = () => c.getSnapshot().project.sides.back;
  expect(await run("ضيف دائرة")).toBe(true);
  const old = doc();
  expect(await run("كبّره ٢٠٪ وخليه أزرق")).toBe(true);
  expect(doc().objectsById["object-1"]).toMatchObject({
    fill: { color: "#2368ce" },
    transform: { width: 228 },
  });
  c.history("undo");
  expect(doc()).toEqual(old);
  expect(await run("add a crown")).toBe(true);
  expect(await run("add a crown")).toBe(true);
  expect(turn("كبّر التاج شوي").dialogue.choices?.plans).toHaveLength(2);
  expect(await run("الثاني")).toBe(true);
  const before = doc();
  expect(await run("حرّك الدائرة لليمين")).toBe(true);
  expect(doc().objectsById["object-1"]!.transform.centerX).toBe(
    before.objectsById["object-1"]!.transform.centerX + 12,
  );
  expect(doc().objectsById["object-3"]).toEqual(before.objectsById["object-3"]);
  expect(await run("rotate it 15 degrees and set opacity to 60%")).toBe(true);
  expect(doc().objectsById["object-1"]).toMatchObject({
    opacity: 0.6,
    transform: { rotationDeg: 15 },
  });
  expect(await run("duplicate it")).toBe(true);
  const prev = doc();
  expect(await run("move it right 9999px and make it gold")).toBe(false);
  expect(doc()).toEqual(prev);
  const d = turn("احذف العنصر يلي محدده").decision;
  if (d.kind !== "plan") throw Error();
  const frame = capture();
  c.select("back", ["object-1"]);
  expect(
    await executePlan(c, d.plan, frame, capture, new AbortController().signal, {
      plan: d.plan,
      expires: Date.now() + 1000,
    }),
  ).toBe(false);
  expect(doc()).toEqual(prev);
});
it("uses the current selection on mixed commands and respects locks", async () => {
  const { controller: c, run, turn } = setup();
  await run("add a crown");
  expect(await run("كبّر الـlogo شوي")).toBe(true);
  expect(await run("كبّرها ٢٠٪ وحرّكها شوي لليمين")).toBe(true);
  expect(await run("copy it to the front")).toBe(true);
  expect(c.getSnapshot().project.sides.front.layerOrder.length).toBe(1);
  c.lockSelection();
  expect(turn("move it left").decision.kind).toBe("say");
});

it("keeps a privacy warning in the preferred language and never confirms a stale delete", () => {
  const { turn, controller, capture } = setup();
  expect(turn("my password is synthetic", { preferred: "ar" }).decision).toMatchObject({
    reply: expect.stringContaining("معلومات خاصة"),
  });
  expect(
    planTurn("yes", controller, capture(), { recent: [] }, {}, { expiredDelete: true }, "en")
      .decision,
  ).toMatchObject({ kind: "say", reply: expect.stringContaining("Nothing was deleted") });
  expect(turn("هل تستطيع إضافة طبقات؟").decision.kind).toBe("say");
});
it("completes a color request or abandons it for an explicit new command", async () => {
  const { run, turn } = setup();
  await run("draw a triangle");
  expect(turn("change its color").dialogue.missing?.need).toBe("ink");
  expect(turn("red").decision).toMatchObject({ plan: { edit: { ink: "#d33832" } } });
  turn("غير لونه");
  expect(turn("شو اسمك؟").decision).toMatchObject({
    kind: "say",
    reply: expect.stringContaining("أونيكس"),
  });
});
it("keeps price requests local, handles follow-ups and preserves the other intent", () => {
  const { turn } = setup();
  for (const q of [
    "شو سعر الهودي؟",
    "طيب لو قطعتين؟",
    "Is the hoodie $75?",
    "How much would it be?",
  ]) {
    const res = turn(q);
    expect(res.external).not.toBe(true);
    expect(res.decision).toMatchObject({
      kind: "say",
      reply: expect.stringMatching(/غير متاح|available/),
    });
  }
  const mixed = turn("How much does this cost and where is the size chart?");
  expect(mixed.dialogue.price).toBe(true);
  expect(mixed.decision).toMatchObject({ kind: "guide", target: "sizeGuide" });
  expect(turn("كيف بكمل للشراء؟").dialogue.price).toBeUndefined();
});
it("blocks monetary model responses and untrusted past totals, but retains edit instructions", () => {
  for (const reply of [
    "$50",
    "السعر ٤٥ ليرة",
    "this should cost forty",
    "حوالي ٩٠–١٢٠",
    "This is USD 29",
    "المجموع ٤٥٠٠٠",
    "€39.99",
  ]) {
    expect(unsafeAmount(reply), reply).toBe(true);
    expect(decodeAnswer({ action: "answer", reply }, "what looks good?", "front")).toBeNull();
  }
  for (const s of [
    "Choose 3 pieces, rotate 30° and stretch to 750%.",
    "قياس ٣٠ × ٤٠ سم، تدوير ٤٥ درجة",
    "Width 420 px",
    "Try a dark theme.",
    "Step 3. Choose 2 sizes.",
  ])
    expect(unsafeAmount(s), s).toBe(false);
});
it("separates site requests, garment colors, questions and quoted wording", () => {
  const { turn } = setup();
  for (const phrase of [
    "غيّر اللون للأزرق",
    "أزرق",
    "بالأزرق",
    "change the color to blue",
    "خلّي الهودي أزرق",
  ])
    expect(turn(phrase).decision, phrase).toMatchObject({ command: { color: "blue" } });
  for (const phrase of [
    "غيّر لون الموقع للأزرق",
    "لا تغير الهودي للأبيض",
    "أزرق؟",
    "هل اللون أبيض؟",
    "غير لون الهودي للأحمر",
    "ما بدي أزرق",
    "go to previous page",
    "Don't change the site to English",
    "«Enable dark mode»",
    "خلّي النص أحمر؟",
    "make the hoodie white?",
    "لون الهودي أزرق غامق",
    "هل فيني غير اللون؟",
  ]) {
    expect(["guide", "say"], phrase).toContain(turn(phrase).decision.kind);
  }
  expect(turn("كيف بغيّر لغة الموقع؟").decision).toMatchObject({ target: "language" });
  expect(turn("حوّل لغة الموقع للإنجليزي").decision).toMatchObject({
    setting: "language",
    value: "en",
  });
  expect(turn("افتح الوضع الليلي").decision).toMatchObject({ setting: "theme", value: "dark" });
  expect(turn("رجع خطوة لورا").decision).toMatchObject({ command: { history: "undo" } });
  expect(turn("تراجع عن آخر تعديل").decision).toMatchObject({ command: { history: "undo" } });
  expect(turn("أعد آخر تعديل").decision).toMatchObject({ command: { history: "redo" } });
});
it("distinguishes praise and text, keeps a mixed command, ignores negation and sarcasm", () => {
  const { turn } = setup();
  for (const phrase of ["كفو", "يسلم هالذوق", "والله إنك شاطر", "Nice work!"])
    expect(turn(phrase).praise, phrase).toBeTruthy();
  for (const phrase of [
    "«كفو»",
    "مو شاطر",
    "Nice work 🙄",
    "Yeah right, great job",
    "اكتب كلمة كفو",
    "مش كفو",
  ])
    expect(turn(phrase).praise, phrase).toBeUndefined();
  expect(turn("كفو، خلي الهودي أزرق")).toMatchObject({
    praise: expect.any(String),
    decision: { command: { color: "blue" } },
  });
  expect(turn('Nice work! Write "Blue"')).toMatchObject({
    praise: expect.any(String),
    decision: { plan: { edit: { create: { text: "Blue" } } } },
  });
});
it("binds font clarification to text and discards stale or superseded questions", async () => {
  const { turn, controller, run } = setup();
  expect(turn("اكتب «نور» بخط").dialogue.missing?.need).toBe("font");
  expect(turn("اميري").decision).toMatchObject({
    plan: { edit: { font: "amiri", create: { text: "نور" } } },
  });
  for (const [phrase, font] of [
    ["اجعل الخط أميري", "amiri"],
    ['set font to "Cairo"', "cairo"],
  ] as const) {
    expect(interpretEdit(phrase, controller, {}, "ar")).toMatchObject({
      query: { name: undefined, edit: { font } },
    });
  }
  await run("add a crown");
  turn("غير الخط");
  expect(turn("هل يمكنني وضع فلاتر للصورة؟").dialogue.missing).toBeUndefined();
  turn("غير الخط");
  controller.remove();
  expect(turn("أميري").decision.kind).toBe("say");
});
