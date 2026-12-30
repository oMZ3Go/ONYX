import { selectedIntent } from "./selection";
import type { Edit, Side } from "./bridge";
import {
  colors,
  idea,
  decide,
  isDestination,
  language,
  safeText,
  technicalCopy,
  type Language,
  type Destination,
  type Decision,
} from "./dialog";
import { blockedInstruction, isAbusive, normal, type Cooldown } from "./policy";
import { garmentPartCopy } from "../components/garment-part-copy";
import type { GarmentPart, HoodieColor } from "../editor/garment-parts";
import type { EditorController } from "../editor/controller";

export type Line = { body: string; user: boolean; id: number; private?: boolean };
type Subject = "image" | "text" | "shape" | "hoodie";
export type Context = {
  recent: Destination[];
  subject?: Subject;
  favorite?: HoodieColor;
  hood?: boolean;
  lastProposal?: "street" | "classic" | "minimal";
  address?: "feminine" | "masculine" | "neutral";
  preferred?: Language;
  lastLanguage?: Language;
  color?: HoodieColor;
  region?: GarmentPart;
  side?: Side;
  action?: "resize" | "font" | "region" | "color" | "help" | "suggest" | "command";
};
export type Live = {
  activeSide: Side;
  color: HoodieColor;
  selection?: Subject | "multiple";
  region?: GarmentPart;
  locked?: boolean;
};
export function readStudio(controller: EditorController): Live {
  const { project, activeSide, selection } = controller.getSnapshot(),
    ids = selection[activeSide];
  const item = ids.length === 1 ? project.sides[activeSide].objectsById[ids[0]!] : undefined;
  return {
    activeSide,
    color: project.garment.color ?? "black",
    region: item?.garmentPart,
    locked: item?.locked,
    selection:
      ids.length > 1
        ? "multiple"
        : !item
          ? undefined
          : item.kind === "text"
            ? "text"
            : item.kind === "image" || item.kind === "artwork"
              ? "image"
              : "shape",
  };
}
export function rememberTool(state: Context, key: Destination): Context {
  const subject: Subject | undefined =
    key === "text"
      ? "text"
      : key === "color"
        ? "hoodie"
        : key === "shapes"
          ? "shape"
          : [
                "crop",
                "placement",
                "pixels",
                "background",
                "halftone",
                "upload",
                "replace",
                "artwork",
              ].includes(key)
            ? "image"
            : state.subject;
  return {
    ...state,
    subject,
    action: "help",
    recent: [...state.recent.filter((x) => x !== key).slice(-7), key],
  };
}
export function understand(
  raw: string,
  prior: Context,
  live: Live,
  locale: Language,
  offer?: Edit,
  cycle = 0,
) {
  const q = normal(raw);
  const ctx: Context = { ...prior };
  const languageChange =
    /^(?:(?:please|رد|احكي|جاوب|كلمني|معي|باللغه|in|speak|reply|switch to|answer|talk to me) )*(?:بالانجليزي|انجليزي|english|بالعربي|عربي|arabic)(?: please| لو سمحت)?$/.test(
      q,
    );
  if (languageChange) ctx.preferred = /english|انجليزي/.test(q) ? "en" : "ar";
  if (/^(?:auto language|reset language|حسب لغتي|الغ تفضيل اللغه)$/.test(q)) delete ctx.preferred;
  const lang = ctx.preferred ?? language(raw, prior.lastLanguage ?? locale);
  ctx.lastLanguage = lang;
  const ar = lang === "ar";
  const local = decide(raw, lang, live.activeSide, offer, cycle);
  const result = (decision: Decision, context = ctx) => ({ decision, context, lang });
  const say = (a: string, b: string) => result({ kind: "say", reply: ar ? a : b });
  if (!safeText(raw) || isAbusive(raw) || local.kind === "accept" || local.kind === "cancel")
    return result(local, prior);
  if (blockedInstruction(raw)) return result(local, prior);
  const literal = local.kind === "command" && "text" in local.command;
  if (!literal && !/[«»“”"]/.test(raw)) {
    if (
      /^(?:امسح ذاكرتك|انسي كل شي|forget (?:everything|my preferences)|clear (?:your )?memory)$/.test(
        q,
      )
    )
      return result({ kind: "clear", scope: "memory" });
    if (/^(?:امسح المحادثه|احذف المحادثه|clear (?:the )?(?:chat|conversation))$/.test(q))
      return result({ kind: "clear", scope: "conversation" });
    if (
      /^(?:خلينا نبدا من الصفر|نبدا من جديد|start (?:over|from scratch)|reset everything)$/.test(q)
    )
      return result({ kind: "clear", scope: "all" });
    if (/^(?:reset|clear|امسح|احذف|انسي)$/.test(q))
      return say(
        "نمْسح المحادثة ولا التفضيلات المحفوظة؟",
        "Clear the conversation or forget preferences?",
      );
    if (/^(?:خليها محليه|الغ السماح|بدون ارسال|local only|stop sharing|revoke permission)$/.test(q))
      return result({ kind: "consent", allow: false });
    if (/^(?:ask me again|اسالني عن الاذن)$/.test(q))
      return result({ kind: "consent", allow: true });
    const favorite = colors.find(([test]) => test.test(q))?.[1];
    if (favorite && /^(?:انس|انسي|forget)/.test(q)) {
      if (ctx.favorite === favorite) delete ctx.favorite;
      if (ctx.color === favorite) delete ctx.color;
      return say("تمام، ما رح اعتمد هاللون كتفضيل.", "I won’t use that color as a preference.");
    }
    if (
      favorite &&
      /^(?:انا )?(?:بحب|بفضل|لوني المفضل|i (?:like|love|prefer)|my favou?rite colou?r)/.test(q)
    ) {
      ctx.favorite = favorite;
      return say("تمام، منراعي هاللون بالأفكار الجاية.", "I’ll keep that color in mind for ideas.");
    }
    if (/لوني المفضل|my favou?rite colou?r/.test(q))
      return ctx.favorite
        ? say(
            "اللون المفضل " + garmentPartCopy.ar.colors[ctx.favorite] + ".",
            "You prefer " + garmentPartCopy.en.colors[ctx.favorite] + ".",
          )
        : say("لسّا ما عنا لون مفضّل.", "There’s no saved favorite color.");
    if (
      /^(?:(?:يا اونيكس|please) )?(?:(?:البس|ارفع|حط|نزل|شيل|اخلع) (?:ال)?(?:طاقيه|كبوش|كابيشون|كابوش|قبعه)|(?:put|pull|raise|lower|take) (?:your |the )?hood(?: up| down| off)?|hood (?:up|down)|take it off)$/.test(
        q,
      ) &&
      (q !== "take it off" || ctx.hood)
    ) {
      ctx.hood = !/نزل|شيل|اخلع|down|lower|off/.test(q);
      return result({ kind: "hood", up: ctx.hood });
    }
    if (
      !offer &&
      /^(?:اي|ايوه|نعم|اه|اكيد|يلا|yes|sure|yeah|ok|okay)(?: ليش لا| ليه لا| why not| يلا)?$/.test(
        q,
      ) &&
      prior.action === "suggest"
    )
      return result({ kind: "suggest", edit: idea(ar, cycle) });
    const selected = selectedIntent(raw, !!offer);
    if (selected) {
      if (selected === "askFont")
        return say(
          "أي خط منختار؟ فينا نجرّب أميري أو Alexandria. مثلاً «غيّر الخط لأميري».",
          "Which font? For example, “change font to Inter” or “change font to Oswald”.",
        );
      if (selected === "askSize")
        return say("قدّيش منغيّر الحجم بالنسبة المئوية؟", "By what percentage?");
      if (selected === "askColor")
        return say("شو اللون اللي منختاره للعنصر؟", "Which color should the selected item use?");
      return result({ kind: "selection", action: selected });
    }
    if (/(?:شلون|كيف|ازاي|how).*?(?:لون (?:هذي|هاد|هاي|العنصر)|its colou?r)/.test(q)) {
      if (!live.selection)
        return say("قصدك لون الهودي ولا لون عنصر بالتصميم؟", "The hoodie or one of its layers?");
      return live.selection === "image"
        ? result({ kind: "guide", target: "replace" })
        : say(
            "من خصائص العنصر المحدد منغيّر لون التعبئة.",
            "Use the fill color in the selected layer’s properties.",
          );
    }
  }
  if (/^(?:لا قصدي|مو هيك|مش هيك|مو هاد|no i meant|not that|that s wrong)(?: |$)/.test(q)) {
    ctx.subject = live.selection === "multiple" ? undefined : live.selection;
    ctx.color = live.color;
    ctx.side = live.activeSide;
    ctx.region = live.region;
    delete ctx.action;
    if (local.kind !== "guide")
      return say(
        "منرجع للتصميم الحالي. قصدك العنصر المحدد ولا الهودي؟",
        "Looking at the current design, do you mean the selection or the hoodie?",
      );
  }
  if (local.kind === "command" || local.kind === "suggest") {
    if (local.kind === "suggest") {
      ctx.action = "suggest";
      ctx.lastProposal =
        local.edit.art === "dragon" ? "street" : local.edit.art ? "classic" : "minimal";
      if (!offer && ctx.favorite) local.edit = { ...local.edit, color: ctx.favorite };
    } else {
      ctx.action = "command";
      if ("text" in local.command) ctx.subject = "text";
      if ("art" in local.command) ctx.subject = "image";
      if ("color" in local.command) {
        ctx.subject = "hoodie";
        ctx.color = local.command.color;
      }
    }
    return result(local);
  }
  if (languageChange || /^(auto language|reset language|حسب لغتي|الغ تفضيل اللغه)$/.test(q))
    return say("تمام، منكمّل بالعربي.", "Sure, let’s continue in English.");
  if (
    /^(?:(?:لا|please) )*(?:خاطبني بالمونث|احكي معي بالمونث|انا (?:بنت|صبيه|انثي|امراه)|i (?:am|m) (?:a )?(?:woman|girl|female)|use feminine)(?: لو سمحت| please)?$/.test(
      q,
    )
  ) {
    ctx.address = "feminine";
    return say("أكيد، رح خاطبك بالمؤنث. شو حابّة نجرّب؟", "I’ll use feminine forms in Arabic.");
  }
  if (
    /^(?:(?:لا|please) )*(?:خاطبني بالمذكر|احكي معي بالمذكر|انا (?:شب|رجل|ذكر|شاب)|i (?:am|m) (?:a )?(?:man|boy|male)|use masculine)(?: لو سمحت| please)?$/.test(
      q,
    )
  ) {
    ctx.address = "masculine";
    return say("أكيد، رح خاطبك بالمذكر. شو حابب نجرّب؟", "I’ll use masculine forms in Arabic.");
  }
  if (
    /صيغه محايده|بالمحايد|انسي تفضيل|انسي جنسي|بدون تذكير|neutral address|use neutral|reset (?:gender|address)/.test(
      q,
    )
  ) {
    ctx.address = "neutral";
    return say("تمام، منكمّل بصيغة محايدة.", "I’ll use neutral wording.");
  }
  const you =
    ctx.address === "feminine"
      ? "فيني ساعدك، شو حابّة نعمل؟"
      : ctx.address === "masculine"
        ? "فيني ساعدك، شو حابب نعمل؟"
        : "شو رأيك نجرّب؟";
  if (ar && ctx.address && /^(?:مرحبا|هلا|سلام|اهلا|كيفك|اهلين|hello|hi|hey)$/.test(q))
    return say("يا هلا! " + you, "");
  const previous = prior.recent.at(-1);
  if (
    /^(?:طيب |and )?(?:ارجع للاداه السابقه|الاداه السابقه|previous tool|the previous tool|show me again|where again|وينها|وينه|دلني عليها|ورجيني مره تانيه|كمان مره)$/.test(
      q,
    )
  ) {
    const key = /previous|السابقه/.test(q) ? (prior.recent.at(-2) ?? previous) : previous;
    return key
      ? result({ kind: "guide", target: key }, rememberTool(ctx, key))
      : say("عن أي أداة عم نحكي؟", "Which tool do you mean?");
  }
  const color = colors.find(([test]) => test.test(q))?.[1];
  if (color) ctx.color = color;
  const face = /الجه[هة] الخلفيه|الضهر|الظهر|عالضهر|\bback\b/.test(q)
    ? "back"
    : /الامام|الصدر|\bfront\b/.test(q)
      ? "front"
      : undefined;
  if (face) ctx.side = face;
  const copy = garmentPartCopy[lang];
  const actual = copy.colors[live.color];
  if (/اي لون حكينا|what colou?r did (?:we|i)|اللون اللي حكينا/.test(q)) {
    const past = prior.color && copy.colors[prior.color];
    return past
      ? say(
          "حكينا عن " + past + "، والهودي هلّق " + actual + ".",
          "We talked about " + past + ". The hoodie is currently " + actual + ".",
        )
      : say("لون الهودي هلّق " + actual + ".", "The hoodie is currently " + actual + ".");
  }
  if (
    (face && prior.subject === "hoodie" && !/صور|نص|image|text/.test(q)) ||
    /(?:لون الهودي (?:هل[قا]|الحالي)|current (?:hoodie )?colou?r|what colou?r is|both sides.*colou?r|لون الجهتين)/.test(
      q,
    )
  ) {
    ctx.action = "color";
    ctx.subject = "hoodie";
    ctx.color = live.color;
    return say(
      "لون الهودي هلّق " + actual + ". الوجه والظهر إلهم نفس اللون.",
      "The hoodie is " + actual + ". One color applies to both the front and back.",
    );
  }
  const region = live.selection ? live.region : ctx.region;
  if (live.region) ctx.region = live.region;
  if (/اي جزء|وين حدد|وين محدد|which (?:area|part)|which sleeve|what part/.test(q)) {
    ctx.action = "region";
    if (/سابق|قبل|previous|last/.test(q) && prior.region)
      return say(
        "آخر جزء حكينا عنه هو " + copy.parts[prior.region] + ".",
        "We last discussed the " + copy.parts[prior.region] + ".",
      );
    if (!live.selection)
      return say(
        "هلّق ما في تحديد. من الطبقات منحدّد عنصر.",
        "Nothing is selected. Pick an item in Layers.",
      );
    if (live.selection === "multiple")
      return say("في أكتر من عنصر محدّد.", "Several items are selected.");
    const name = region ? copy.parts[region] : copy.entire;
    return say(
      "منطقة طباعة العنصر الحالي هي " + name + ".",
      "The current print area is " + name + ".",
    );
  }
  const subject = /صور|image|photo|picture/.test(q)
    ? "image"
    : /نص|\btext\b/.test(q)
      ? "text"
      : (live.selection ?? ctx.subject);
  const resized =
    /كبرها|صغرها|بكبر|بصغر|تغيير الحجم|غير حجم|resize|make (?:it|this|the (?:image|text)) (?:bigg|small|larg)er/.test(
      q,
    );
  const font =
    /غير (?:ال )?font|غير الخط|غير خط|خط تاني|change (?:its |my |the )?font|another font/.test(q);
  if (font || resized) {
    if (!subject || subject === "multiple" || subject === "hoodie")
      return say(
        "قصدك صورة ولا نص؟ منحدّد عنصر واحد أول شي.",
        "Do you mean an image or text? Select one item first.",
      );
    if (live.locked)
      return say(
        "العنصر مقفول. أول شي منفكّ القفل من الطبقات.",
        "Unlock the item in Layers first.",
      );
    if (font && subject !== "text")
      return say(
        "الخط للنص بس. لازم نحدّد طبقة نص أو نفتح أداة النص.",
        "Choose a text layer or open Text to change the font.",
      );
    ctx.subject = subject;
    ctx.action = font ? "font" : "resize";
    if (font)
      return say(
        live.selection === "text"
          ? "النص محدّد. من خصائص النص منفتح قائمة الخط ومنختار الخط الجديد."
          : "من أداة النص منكتب العبارة، وبعدين منفتح قائمة الخط ومنختار الخط الجديد.",
        live.selection === "text"
          ? "With the text selected, open the font menu in Text properties."
          : "In Text, enter your wording and choose a typeface from the font menu.",
      );
    if (subject === "text")
      return say(
        "منحدّد النص ومنغيّر حجم الخط من خصائص النص.",
        "Select the text and adjust the font size in Text properties.",
      );
    const name = subject === "image" ? "الصورة" : "الشكل";
    return say(
      (live.selection === subject ? name + " محدّدة. " : "بعد ما نضيف " + name + "، منحدّدها. ") +
        "منسحب من الزاوية لتغيير الحجم، أو منعدّل العرض من الخصائص مع ربط الأبعاد.",
      (live.selection === subject
        ? "With the " + subject + " selected, "
        : "After adding the " + subject + ", select it and ") +
        "drag a corner to resize it. For precision, set the width with proportions linked.",
    );
  }
  if (/^(?:طيب |and )?(?:وبعدين|شو بعدين|then what|what next|what s next)$/.test(q) && previous)
    return previous === "upload"
      ? say(
          "منختار الصورة، منعاينها وبعدين منضغط إضافة.",
          "Choose the image, check its preview, then press Add.",
        )
      : previous === "text"
        ? say(
            "منكتب العبارة ومنختار الخط، وبعدين إضافة.",
            "Enter the wording, choose the font, then press Add.",
          )
        : result({ kind: "guide", target: previous });
  if (local.kind === "guide") return result(local, rememberTool(ctx, local.target));
  if (
    local.kind === "say" &&
    local.ask &&
    prior.recent.length &&
    /^(?:طيب|then|and|what about|شو عن|وكيف)/.test(q)
  )
    return result({
      ...local,
      reply: ar
        ? "قصدك نكمّل بنفس الأداة، ولا نغيّر العنصر المحدّد؟"
        : "Continue with that tool or change the selection?",
    });
  if (
    local.kind === "say" &&
    /نجرّب|نصمّم|نعمل شي|فكرة تصميم|designing|shall we try|design suggestion|want an idea/i.test(
      local.reply,
    )
  )
    ctx.action = "suggest";
  return result(local);
}

const key = "onyx-chat-tab-v1";
export type Permission = "ask" | "allow" | "local";
export function restore() {
  const empty: { lines: Line[]; context: Context; permission: Permission } = {
    lines: [],
    context: { recent: [] },
    permission: "ask",
  };
  try {
    const obj = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      !obj ||
      obj.expires < Date.now() ||
      !Number.isFinite(obj.expires) ||
      !Array.isArray(obj.lines) ||
      !Array.isArray(obj.context?.recent)
    ) {
      sessionStorage.removeItem(key);
      return empty;
    }
    const ctx = obj.consentVersion === 3 ? obj.context : { recent: [] };
    const context: Context = { recent: ctx.recent.filter(isDestination).slice(-8) };

    if (["image", "text", "shape", "hoodie"].includes(ctx.subject)) context.subject = ctx.subject;

    if (typeof ctx.hood === "boolean") context.hood = ctx.hood;
    if (["street", "classic", "minimal"].includes(ctx.lastProposal))
      context.lastProposal = ctx.lastProposal;
    if (["black", "white", "blue"].includes(ctx.color)) context.color = ctx.color;
    if (["front", "back"].includes(ctx.side)) context.side = ctx.side;
    if (["resize", "font", "region", "color", "help", "suggest", "command"].includes(ctx.action))
      context.action = ctx.action;

    if (["en", "ar"].includes(ctx.lastLanguage)) context.lastLanguage = ctx.lastLanguage;
    if (Object.hasOwn(garmentPartCopy.en.parts, ctx.region)) context.region = ctx.region;
    const lines = (obj.consentVersion === 3 ? obj.lines : [])
      .filter(
        (l: Line) =>
          l &&
          typeof l.user === "boolean" &&
          typeof l.body === "string" &&
          l.body.length <= 500 &&
          Number.isSafeInteger(l.id) &&
          (l.user || !technicalCopy(l.body)) &&
          safeText(l.body),
      )
      .slice(-16);
    return {
      lines: lines as Line[],
      context,
      permission:
        obj.permission === "local"
          ? ("local" as const)
          : obj.permission === "allow" && obj.consentVersion === 3
            ? ("allow" as const)
            : ("ask" as const),
    };
  } catch {
    return empty;
  }
}
export function persist(lines: Line[], context: Context, permission: Permission) {
  try {
    if (
      !lines.length &&
      permission === "ask" &&
      Object.keys(context).length === 1 &&
      !context.recent.length
    ) {
      sessionStorage.removeItem(key);
      return;
    }
    sessionStorage.setItem(
      key,
      JSON.stringify({
        expires: Date.now() + 1800000,
        context,
        permission,
        consentVersion: 3,
        lines: lines.filter((l) => !l.private && safeText(l.body)).slice(-16),
      }),
    );
  } catch {
    /* Storage may be disabled. */
  }
}
export function breakState(): Cooldown {
  try {
    const until = Number(localStorage.getItem("onyx-rabbit-expiry-v2"));
    if (until > Date.now() && until <= Date.now() + 120000) return { until };
  } catch {
    /* optional */
  }
  return { until: 0 };
}
export function persistBreak(value: Cooldown) {
  try {
    localStorage.setItem("onyx-rabbit-expiry-v2", String(value.until));
  } catch {
    /* optional */
  }
}
