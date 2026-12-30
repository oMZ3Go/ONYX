import { normal, blockedInstruction, isAbusive } from "./policy";
import { safeText, type Language } from "./dialog";

const palette = [
  ["blue", "أزرق", "#2368ce", "زرقا", "زرقاء", "ازرقه", "زرق", "ازرء"],
  ["red", "أحمر", "#d33832", "حمرا", "حمراء"],
  ["white", "أبيض", "#ffffff", "بيضا", "بيضاء", "ابيضه", "بيض"],
  ["black", "أسود", "#000000", "سودا", "سوداء", "اسوده", "سود"],
  ["gold", "ذهبي", "#d4af37", "دهبي", "golden"],
  ["green", "أخضر", "#249350", "خضرا", "خضراء"],
  ["purple", "بنفسجي", "#8948c7", "موف", "violet"],
  ["yellow", "أصفر", "#ffce2e", "صفرا", "صفراء"],
  ["pink", "وردي", "#f08bac", "زهري", "بمبي"],
  ["orange", "برتقالي", "#ef812b"],
  ["grey", "رمادي", "#888888", "gray", "رصاصي"],
  ["navy", "كحلي", "#1a3651"],
  ["turquoise", "فيروزي", "#20b2aa", "teal"],
  ["brown", "بني", "#874e34"],
  ["beige", "بيج", "#ddc9a5"],
  ["silver", "فضي", "#c0c0c0"],
  ["sky blue", "سماوي", "#87ceeb"],
] as const;
const swatches = new Map<string, (typeof palette)[number]>();
for (const row of palette) for (const word of row) swatches.set(normal(word), row);
export function colorIn(text: string) {
  const hex = text.match(/#[a-f0-9]{6}(?![a-z0-9])/i)?.[0].toLowerCase();
  if (hex) return { key: hex, ink: hex };
  const q = normal(text);
  if (/\bsky blue\b/.test(q)) return { key: "sky blue", ink: "#87ceeb" };
  for (const word of q.split(" ")) {
    const row = swatches.get(word) ?? swatches.get(word.replace(/^(?:و)?(?:بال|لل|ال|ب|ل)/, ""));
    if (row) return { key: row[0], ink: row[2] };
  }
}
export type Preferences = {
  name?: string;
  color?: string;
  style?: string;
  preferred?: Language;
  address?: "feminine" | "masculine" | "neutral";
};
type Slot = keyof Preferences;
export const preferenceKey = "onyx-rabbit-preferences-v3:guest";
const labels: Record<Slot, [string, string]> = {
  name: ["الاسم", "Name"],
  color: ["اللون المفضّل", "Favorite color"],
  style: ["الستايل", "Style"],
  preferred: ["اللغة", "Language"],
  address: ["صيغة الخطاب", "Address"],
};
function cleanWords(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[\p{L}\p{M}][\p{L}\p{M} '-]{0,39}$/u.test(v) &&
    v.split(/\s+/).length <= 4 &&
    safeText(v) &&
    !blockedInstruction(v) &&
    !isAbusive(v) &&
    !/password|secret|address|phone|passcode|token|key|medical|health|عنوان|هاتفي|كلمه (?:سر|المرور)|رقمي|مفتاح|حسابي|مرضي|المفضل|my name/.test(
      normal(v),
    )
  );
}
function checked(raw: unknown): Preferences {
  const data = (raw ?? {}) as Preferences;
  const p: Preferences = {};
  if (cleanWords(data.name)) p.name = data.name;
  if (cleanWords(data.style)) p.style = data.style;
  if (typeof data.color === "string" && colorIn(data.color)?.key === data.color)
    p.color = data.color;
  if (data.preferred === "en" || data.preferred === "ar") p.preferred = data.preferred;
  if (data.address === "feminine" || data.address === "masculine" || data.address === "neutral")
    p.address = data.address;
  return p;
}
export function loadPreferences(): Preferences {
  try {
    return checked(JSON.parse(localStorage.getItem(preferenceKey) ?? "{}"));
  } catch {
    return {};
  }
}
export function savePreferences(p: Preferences) {
  try {
    const data = checked(p);
    if (Object.keys(data).length) localStorage.setItem(preferenceKey, JSON.stringify(data));
    else localStorage.removeItem(preferenceKey);
    return JSON.stringify(loadPreferences()) === JSON.stringify(data);
  } catch {
    return false;
  }
}
function display(p: Preferences, slot: Slot, ar: boolean) {
  const v = p[slot];
  if (!v) return "";
  if (slot === "color") return v.startsWith("#") ? v : (swatches.get(normal(v))?.[ar ? 1 : 0] ?? v);
  if (slot === "preferred") return v === "ar" ? "العربية" : "English";
  if (slot === "address" && ar)
    return v === "neutral" ? "محايد" : v === "feminine" ? "مؤنث" : "مذكر";
  return v;
}

export type Recall = { reply: string; update?: Preferences; ask?: Slot; wipe?: true };
export function recall(
  raw: string,
  p: Preferences,
  lang: Language,
  waiting?: Slot,
): Recall | undefined {
  const q = normal(raw)
    .replace(/^(?:please |لو سمحت )/, "")
    .replace(/(?: please| لو سمحت)$/, "");
  const ar = lang === "ar";
  const say = (a: string, b: string) => (ar ? a : b);
  const forget = /^(?:انس|انسي|امسح|احذف|الغي|forget|remove|delete|clear|reset)(?: |$)/.test(q);
  if (
    /^(?:امسح (?:كل )?(?:ذاكرتك|الذاكره|تفضيلاتي)|انس(?:ي)? (?:كل شي.?|كل حاجه|تفضيلاتي|كل تفضيلاتي)|forget (?:everything(?: about me)?|(?:all )?my preferences)|clear (?:your |my )?memory)$/.test(
      q,
    )
  )
    return { wipe: true, reply: "" };
  if (
    /^(?:شو|ايش|ماذا|وش|ذكرني|what|list|show|tell me).*(?:ذاكرتك|بتتذكر عني|بتعرف عني|حافظ عني|تتذكر عني|تعرف عني|تفضيلاتي|remember about me|know about me|my preferences|your memory|have you saved)/.test(
      q,
    )
  ) {
    const values = (Object.keys(labels) as Slot[])
      .filter((k) => p[k])
      .map((k) => labels[k][ar ? 0 : 1] + " " + display(p, k, ar));
    return {
      reply:
        values.join(" · ") ||
        say("لسّا ما حفظت أي تفضيل.", "I don’t have any saved preferences yet."),
    };
  }
  const slot: Slot | undefined =
    /لوني|اللون (?:المفضل|يلي بحب|اللي بحب)|اي لون بحب|fav(?:ou?rite)? colou?r|my colou?r/.test(q)
      ? "color"
      : /اسمي|تناديني|my (?:preferred )?name|call me/.test(q)
        ? "name"
        : /ستايلي|اسلوبي|نمط التصميم|ستايل التصميم|my (?:favou?rite |preferred )?(?:design )?style/.test(
              q,
            )
          ? "style"
          : /لغتي|تفضيل اللغه|my (?:preferred )?language|language preference/.test(q)
            ? "preferred"
            : /صيغه الخطاب|تفضيل المخاطبه|address preference/.test(q)
              ? "address"
              : undefined;
  const color = colorIn(raw);
  if (forget && (slot || (/^(?:انس|forget)/.test(q) && color))) {
    const key = slot ?? "color";
    const update = { ...p };
    if (slot || color?.key === p.color) delete update[key];
    return { update, reply: say("شلت هالتفضيل من الذاكرة.", "I’ve cleared that preference.") };
  }
  const ask = (key: Slot): Recall => ({
    ask: key,
    reply: {
      color: say("شو لونك المفضّل؟", "What’s your favorite color?"),
      name: say("شو بتحب ناديلك؟", "What should I call you?"),
      style: say("أي ستايل بتفضّل؟", "What design style do you like?"),
      preferred: say("عربي ولا إنجليزي؟", "Arabic or English?"),
      address: say("أي صيغة بتفضل؟", "How should I address you?"),
    }[key],
  });
  const question =
    /^(?:شو|وش|ايش|ما |ماذا|مين|بتعرف|بتتذكر|تتذكر|هل |what|which|do you|can you tell|tell me|remind me|ذكرني)/.test(
      q,
    ) || /[?؟]$/.test(raw);
  if (slot && question && !/^(?:كيف|how|can you (?:make|paint))/.test(q)) {
    const value = display(p, slot, ar);
    return value ? { reply: labels[slot][ar ? 0 : 1] + " " + value + "." } : ask(slot);
  }
  if (/^(?:لا |ما |مو |مش |don t |do not )/.test(q)) return;
  const start = q.replace(
    /^(?:(?:تذكر|احفظ|خلي ببالك|remember|keep in mind|actually|تصحيح|قصدي|بالمناسبه)(?: اني| انو| ان| that)? )+/,
    "",
  );
  let key: Slot | undefined, value: string | undefined;
  const short = raw.trim().replace(/[.!،,]+$/, "");
  const name = short.match(
    /^(?:(?:تذكّ?ر|احفظ|remember|actually)[،,]?\s+(?:(?:أن|إنو|ان|انو|that)\s+)?)?(?:(?:غير|غيّر|بدل|change|update|set)\s+)?(?:اسمي|ناديني|نادني|سميني|my (?:preferred )?name|call me)(?:(?:\s+(?:هو|is|to|إلى|الى))?\s+|[:=]\s*)(.+)$/iu,
  );
  const style = short.match(
    /^(?:(?:تذكّ?ر|احفظ|remember|actually)[،,]?\s+(?:(?:أني|إني|that)\s+)?)?(?:ستايلي|أسلوبي|اسلوبي|(?:بحب|بفضّ?ل|أحب) (?:ال)?ستايل|my (?:favou?rite |preferred )?(?:design )?style|i (?:prefer|love|like))\s+(?:(?:المفضل|هو|is)\s+)*(.+?)(?: (?:designs?|style))?$/iu,
  );
  if (name) {
    key = "name";
    value = name[1];
  } else if (
    /^(?:(?:غير|بدل|عدل|صحح|خلي|update|set|change) )?(?:(?:انا )?(?:بحب|احب|بفضل|افضل|اعشق)|لوني المفضل|اللون المفضل|i (?:like|love|prefer)|my fav(?:ou?rite)? colou?r)(?: |$)/.test(
      start,
    ) &&
    color &&
    !/هودي|نص |hoodie|text|layer|تصميم/.test(start)
  ) {
    key = "color";
    value = color.key;
  } else if (
    /^(?:لغتي|بحب احكي|بفضل (?:اللغه )?|my (?:preferred )?language|i prefer).*(?:english|arabic|عربي|انجليزي)/.test(
      start,
    )
  ) {
    key = "preferred";
    value = /english|انجليزي/.test(start) ? "en" : "ar";
  } else if (
    style &&
    !color &&
    (/style|design|ستايل|اسلوب/.test(q) ||
      /^(?:مينيمال|بسيط|كلاسيك|رياضي|ستريت وير|ريترو|minimal(?:ist)?|retro|vintage|streetwear|classic|sporty)$/.test(
        normal(style[1] ?? ""),
      ))
  ) {
    key = "style";
    value = style[1];
  } else if (
    (waiting || /^قصدي |^actually |^i meant /.test(q)) &&
    color &&
    start.split(" ").length <= 3 &&
    !/كبر|لون |خلي|اجعل|add|make|paint|قم|حط|نص/.test(start)
  ) {
    key = "color";
    value = color.key;
  } else if (
    (waiting === "name" || waiting === "style") &&
    cleanWords(short) &&
    !/(?:^| )(?:hello|hi|thanks|undo|add|create|make|change|move|كيف|مرحبا|شو|احذف|تراجع|ضيف|حط|اكتب|كبر|خلي|تمام|شكرا|لا|اي|مين|البس|اشلح|شيل|انسي|انس|لون|اعمل|عدل|امسح|ارفع|كيفك|اسمي|نعم|yes|no|forget|remove|delete|hat|hood|who|what|how)(?: |$)/.test(
      q,
    )
  ) {
    key = waiting;
    value = short;
  }
  if (key && value) {
    const update = checked({ ...p, [key]: value });
    if (update[key] !== value) return ask(key);
    const v = display(update, key, ar);
    return {
      update,
      reply:
        key === "name"
          ? say("رح ناديلك " + v + ".", "I’ll call you " + v + ".")
          : say("حفظت تفضيلك لهالمتصفح، " + v + ".", "I’ll remember " + v + " in this browser."),
    };
  }
  if (slot && /^(?:my |لوني المفضل|ستايلي|اسمي$)/.test(q)) return ask(slot);
}
