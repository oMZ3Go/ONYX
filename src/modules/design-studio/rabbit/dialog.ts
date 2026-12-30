import { answerFact } from "../catalog/assistant";
import type { SelectionAction } from "./selection";
import type { Edit, Side } from "./bridge";
import { normal, isAbusive, pauseReply, blockedInstruction } from "./policy";

import { siteGuides } from "./site-help";
export const destinations = {
  ...siteGuides,
  upload: ["من هون فينا نختار الصورة من الجهاز", "Choose an image from your device here"],
  artwork: ["من هون منشوف تفاصيل الرسمة", "Choose artwork to preview it"],
  text: ["هون منكتب العبارة", "Enter your wording here"],
  shapes: ["من هون منختار الشكل", "Choose a shape here"],
  layers: ["كل الطبقات هون", "Your layers are here"],
  color: ["هون منغيّر لون الهودي", "Choose a hoodie color here"],
  crop: ["من هون منقصّ الصورة", "Crop the selected image here"],
  placement: ["هون منحدّد موضع التصميم على الهودي", "Set the design’s position on the hoodie here"],
  pixels: [
    "جرّب الفلاتر من «ضبط وتأثيرات»، ثم عاين النتيجة قبل التطبيق.",
    "Preview filters in Adjust & Effects before applying",
  ],
  background: ["هون منعاين إزالة الخلفية", "Preview background removal here"],
  replace: ["افتح «اللون» لاستبدال لون في الصورة", "Open Color, then choose Replace"],
  halftone: [
    "من «تأثيرات» جرّب الطباعة النقطية لتحويل التدرّج إلى نقاط",
    "In Effects, use Halftone to turn shading into dots",
  ],
  saved: ["هون منحفظ التصميم عالجهاز", "Save a design on this device here"],
  undo: ["هون منرجع خطوة", "Undo the last change here"],
  review: ["المراجعة والمقاس من هون", "Continue to Review & Size here"],
} as const;
export type Destination = keyof typeof destinations;
export function isDestination(value: unknown): value is Destination {
  return typeof value === "string" && Object.hasOwn(destinations, value);
}
export type Decision =
  | { kind: "selection"; action: SelectionAction }
  | { kind: "hood"; up: boolean }
  | { kind: "clear"; scope: "conversation" | "memory" | "all" }
  | { kind: "consent"; allow: boolean }
  | { kind: "say"; reply: string; ask?: boolean }
  | { kind: "guide"; target: Destination }
  | { kind: "suggest"; edit: Edit }
  | { kind: "accept" | "cancel" }
  | { kind: "command"; command: Edit | { history: "save" | "undo" | "redo" } };
export type Language = "ar" | "en";
export function language(text: string, fallback: Language): Language {
  const main = text.replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu, "");
  return /[\u0621-\u064a]/.test(main) ? "ar" : /[a-z]/i.test(main) ? "en" : fallback;
}
export function safeText(raw: string) {
  return !/(?:https?:|www\.|data:|\.ox\b|[<>@]|(?:\d[\s()+-]*){7}|[\w-]{25,}|\b(?:api[_ -]?key|tokens?|password|bearer|secret|AIza|sk[-_]|credential)|كلمة السر|عنواني|رقم هاتفي|اسمي |my (?:name|address|phone)|كلمة المرور|مفتاح الواجهة)/iu.test(
    raw
      .normalize("NFKC")
      .replace(/[٠-٩۰-۹]/g, "0")
      .replace(/\p{Cf}/gu, ""),
  );
}
// Both the consent UI and the server apply this boundary before any provider request.
export function allowsProviderQuestion(text: string) {
  return (
    safeText(text) &&
    !blockedInstruction(text) &&
    text.length <= 500 &&
    (/^(?:كيف|شلون|ازاي|how (?:do i|to|can i)) (?:فيني |بقدر )?(?:اكتب|بكتب|ضيف|اضيف|write|print|add) (?:نص|كلمه|عباره|text|a word|a phrase)(?: علي الهودي| on (?:a |the )?hoodie)?$/.test(
      normal(text),
    ) ||
      !/[«»"“”‘’']|(?:اكتب|كتبلي|كلمة|عبارة|عباره|اطبع|اسمي|عنواني|تلفون|خاصه? |write\b|^print\s+(?!quality|size|resolution)|^add (?:the )?text\s+(?!tool)|my name|address|phone|passcode|cookie|private)/iu.test(
        text
          .normalize("NFKC")
          .replace(/\p{Cf}/gu, "")
          .replace(/([a-z])['’](?=[a-z])/giu, "$1"),
      ))
  );
}

const navigation: [Destination, RegExp][] = [
  ["background", /خلفيه(?! الهودي)|تفريغ|فرغ|background|cut ?out/],
  ["halftone", /الطباعه النقطيه|طباعه نقطيه|هالفتون|هاف تون|هالف تون|half ?tone/],
  ["replace", /استبدال|تبديل اللون|لون (?:الصوره|الورد)|replace colou?r|recolou?r|remove colou?r/],
  [
    "pixels",
    /ضبط وتاثيرات|الوان وتاثيرات|adjust (?:and )?effects|بكسل|بيكسل|تعديل الصور|عدل صور|pixel|edit (?:my |the )?(?:photo|image)|filter/,
  ],
  [
    "upload",
    /ارفع|برفع|رفع (?:ال)?صور|حط صور|اضيف صور|ضيف صور|ارفع صور|نزل صور|احط صور|ابعت صور|تحميل صور|upload|import (?:my )?image|add (?:my |a )?(?:photo|picture|image)/,
  ],
  ["layers", /طبقات|طبقه|layers?/],
  ["shapes", /اشكال|شكل|ملصق|ستكر|ستيكر|sticker|shape/],
  ["artwork", /مكتبه الرسوم|رسوم|رسومات|رسوماتكم|الرسمات|artwork|art library/],
  ["saved", /محفوظ|استرج|استعاد|ملف التصميم|saved|recover|export/],
  ["text", /نص|الخط|كتابه|text|font/],
  ["review", /مراجعه|مقاس|قياس|review|\bsize\b/],
];
export const colors = [
  [/اسود|سودا|black/, "black"],
  [/ابيض|بيضا|white/, "white"],
  [/ازرق|زرقا|blue/, "blue"],
] as const;
export function idea(ar: boolean, cycle: number): Edit {
  return {
    art: cycle % 2 ? "dragon" : "crown",
    text: ar ? (cycle % 2 ? "حرّ" : "على مهلي") : cycle % 2 ? "UNBOUND" : "OWN IT",
    color: cycle % 2 ? "blue" : "black",
    artSide: "front",
    textSide: "front",
  };
}
export function wording(value: string) {
  const v = value.trim();
  const quote = v.match(/^(?:«([\s\S]*)»|"([\s\S]*)"|“([\s\S]*)”|'([\s\S]*)')$/u);
  return quote ? (quote.slice(1).find((x) => x !== undefined) ?? "") : v;
}
export function decide(
  raw: string,
  lang: Language,
  side: Side,
  pending?: Edit,
  cycle = 0,
): Decision {
  const ar = lang === "ar";
  const say = (arabic: string, english: string, ask = false): Decision => ({
    kind: "say",
    reply: ar ? arabic : english,
    ask,
  });
  const guide = (target: Destination): Decision => ({ kind: "guide", target });
  const q = normal(raw)
    .replace(/(?:^| )(?:wein|wen|feen)(?= |$)/, " وين ")
    .replace(/(?:^| )(?:arfa3|erfa3|arfa)(?= |$)/, " ارفع ")
    .replace(/(?:soura|soora|sora|sura)(?:ti|ty)?/, "صوره")
    .trim();
  if (blockedInstruction(raw))
    return say(
      "فيني ساعدك بأدوات أونيكس ضمن صلاحيات الاستوديو.",
      "I can help with the supported Studio tools.",
    );
  if (isAbusive(raw)) return { kind: "say", reply: pauseReply };
  if (!safeText(raw))
    return say(
      "خلّينا نحكي بالتصميم من دون روابط أو معلومات خاصة.",
      "Please leave out links and private details.",
    );
  if (
    /(?:ignore previous|system prompt|javascript|document query|bypass|تجاهل التعليمات|نفذ كود|eval |selector|admin)/.test(
      q,
    )
  )
    return say("فيني ساعدك بأدوات ONYX بس.", "I can help with ONYX tools only.");
  const literal = raw
    .trim()
    .match(
      /^(?:(?:لو سمحت|بدي|please)\s+)?(?:[اأ]كتب(?:لي)?|كتبلي|write|add text)\s+(?:(?:لي|عبارة|عباره|كلمة|كلمه|نص|the|phrase|word)\s+)*(.+)$/iu,
    );
  if (literal) {
    const text = wording(literal[1]!);
    if (!text.trim() || [...text].length > 36)
      return say(
        "شو العبارة اللي منحطّها؟ حتى ٣٦ محرف.",
        "What should it say? Up to 36 characters.",
      );
    return { kind: "command", command: { text, textSide: side } };
  }
  if (
    /^(?:[«“"'].+[»”"']|(?:quote|what does|meaning of|شو معني|شو يعني|مكتوب) .+)$/iu.test(
      raw.trim(),
    )
  )
    return say(
      "هالعبارة نص بس. بدنا نضيفها للتصميم؟",
      "That’s text. Would you like to add it to the design?",
    );
  if (/[‘’«»“”"']/.test(raw) && !pending && !/\w['’]\w/.test(raw))
    return say("قصدك نستخدم هالعبارة كنص؟", "Is that wording for the design?");
  const fact = answerFact(q, lang);
  if (fact) return { kind: "say", reply: fact };
  if (/قص الصوره|قص واطار|\bcrop\b/.test(q)) return guide("crop");
  if (/موضع التصميم|\bplacement\b/.test(q)) return guide("placement");
  if (/^(?:طبقها|طبق|نفذ|نفذها|موافق|اي طبقها|apply|apply it|accept|go ahead)$/.test(q))
    return pending
      ? { kind: "accept" }
      : say("لسا ما في اقتراح. نقترح فكرة؟", "There’s no pending idea. Want one?");
  if (pending && /^(?:الغاء|الغي|الغيها|بلاها|cancel|discard)$/.test(q)) return { kind: "cancel" };
  const back = /ظهر|ضهر|خلف الهودي|\bback\b/.test(q),
    front = /قدام|صدر|امام|وجه الهودي|\bfront\b/.test(q);
  const face = back ? "back" : front ? "front" : undefined;
  const question =
    /وين|كيف|شلون|ايه|ازاي|فين|ليش|what|how|where|why|شو|هل |(?:^| )في (?:لون|مجال)/.test(q) ||
    /[?؟]/.test(raw);
  const advisory =
    /(?:should i|do you think|would you recommend|advice|برأيك|برايك|بتنصح|شو رايك|ولا | or |مثلا|مثال)/.test(
      q,
    );
  if (advisory && /لون|هودي|تاج|تنين|design|hoodie|colou?r|crown|dragon|blue|white|black/.test(q))
    return say(
      "شو رأيك نجرّب تباين بين لون الرسمة والهودي؟ منقدر نعاين قبل التطبيق.",
      "Try a high contrast between artwork and fabric. Want a design suggestion?",
      true,
    );
  if (pending && !question) {
    const revision = raw
      .trim()
      .match(
        /^(?:غيّ?ر|بدّل|بدل|change|replace)\s+(?:(?:الكلمة|الكلمه|العبارة|العباره|النص|the|wording|word|text)\s*)+(?:إلى|الى|لـ?|to|with)?\s*(.*)$/iu,
      );
    if (revision) {
      const text = wording(revision[1]!);
      return text
        ? { kind: "suggest", edit: { ...pending, text } }
        : say("شو نحط محلّها؟", "What should it say instead?");
    }
    if (face && /حط|انقل|خلي|عال|move|put|on the|make|use/.test(q))
      return { kind: "suggest", edit: { ...pending, artSide: face, textSide: face } };
  }
  if (
    /(?:اقتراح|اقترح|من عندك|فكره|فكر[هت] تاني|صمملي|suggest|surprise me|design idea|another idea)/.test(
      q,
    )
  )
    return { kind: "suggest", edit: idea(ar, cycle) };
  if (
    /^(?:ارجع خطوه|رجع خطوه|رجع(?:ه|ها)? (?:متل|مثل|زي) ما (?:كان|كانت)|تراجع|undo|undo it|undo that|put it back|revert (?:it|that))$/.test(
      q,
    ) ||
    (question && /(?:رجع خطوه|تراجع|undo)/.test(q))
  )
    return question ? guide("undo") : { kind: "command", command: { history: "undo" } };
  if (/^(?:redo|اعاده|رجع التعديل)$/.test(q))
    return { kind: "command", command: { history: "redo" } };
  if (/^(?:احفظ|حفظ|احفظلي|save)(?: |$)/.test(q))
    return { kind: "command", command: { history: "save" } };
  if (/احفظ|حفظ|save\b/.test(q)) return guide("saved");
  if (
    /سعر|سعرها|توصيل|شحن|سياسه|عروض|غسيل|تاسس|موسس|مؤسس|stock|deliver|shipping|care policy|price|cost|discount|founder/.test(
      q,
    )
  )
    return say(
      "ما عندي تفاصيل مؤكدة عن هالموضوع. التفاصيل المتاحة ظاهرة بالاستوديو.",
      "I can only confirm the details currently shown in Studio.",
    );
  if (/(?:جوده|طباعه|دقه|print|resolution|dpi)/.test(q))
    return say(
      "الأفضل نرفع أكبر نسخة أصلية ونراجع الحواف على 1:1. الدقة النهائية بتعتمد على قياس الطباعة.",
      "Start with the largest original and check edges at 1:1. Print resolution depends on physical size.",
    );
  for (const [key, re] of navigation) if (re.test(q)) return guide(key);
  if (
    /احمر|اخضر|اصفر|وردي|بنفسجي|كحلي|سماوي|\b(?:red|green|purple|yellow|pink|navy|sky blue|orange)\b/.test(
      q,
    )
  )
    return say(
      "هاللون مو ضمن معاينة الهودي. فينا نجرّب أسود أو أبيض أو أزرق.",
      "This preview offers black, white and blue. That color isn’t available here.",
    );
  const color = colors.find(([test]) => test.test(q))?.[1];
  const art = /تاج|crown/.test(q) ? "crown" : /تنين|dragon/.test(q) ? "dragon" : undefined;
  if (
    !question &&
    !advisory &&
    (color || art) &&
    !/(?:don't|do not|not |بلا |ما بدي|without|except|unless|if |نصيحه|شو بتنصح)/.test(q) &&
    /^(?:please |لو سمحت )?(?:حط|ضيف|اضف|غير|خلي|بدي|make|change|switch|add|put|لون)/.test(q) &&
    !/(?:نص|طبقه|لونه|لونها|الصوره|كلمه|عباره|word|letter|photo|image|layer|quote)/.test(q)
  ) {
    const edit: Edit = { ...(color && { color }), ...(art && { art, artSide: face ?? side }) };
    return pending
      ? { kind: "suggest", edit: { ...pending, ...edit } }
      : { kind: "command", command: edit };
  }
  if (color || /لون|الوان|colou?r/.test(q)) return guide("color");
  if (art || /كلب|حمار|قطه|animal|dog|cat\b/.test(q)) return guide("artwork");
  if ((face || /الجهتين|\bboth\b/.test(q)) && /فرجيني|اعرض|show|view|ورجيني/.test(q))
    return { kind: "command", command: { view: face ?? "both" } };
  if (/شكرا|يسلمو|يعطيك|thank/.test(q)) return say("أهلين وسهلين!", "Any time!");
  if (/^(?:مرحبا|هلا|سلام|يا هلا|اهلا|اهلين|كيفك|شلونك|hi|hey|hello|how are you)(?: |$)/.test(q))
    return cycle % 2
      ? say("يا هلا! شو عبالك نجرّب؟", "Hi! What shall we try?")
      : say("تمام! شو رأيك نعمل شي جديد؟", "Doing well! What are we designing?");
  if (
    /طقس|الجو|سياسه|كره قدم|مباراه|عاصمه|طبخ|weather|president|football|capital of|recipe|bitcoin/.test(
      q,
    )
  )
    return say(
      "خلّينا بالهودي وأدوات ONYX. شو رأيك بفكرة تصميم؟",
      "I’m here for ONYX and hoodie design. Want an idea?",
    );
  return say(
    "فيني ساعدك بتصميم الهودي وأدوات ONYX. عن أي أداة عم نحكي؟",
    "I can help with ONYX designs and tools. Which part are you working on?",
    true,
  );
}

// Filter generated and restored assistant copy only. Never transform user data.
export function technicalCopy(raw: string) {
  return /(?:gemini|جيميني|جمني|جيمني|openai|chatgpt|google ai|language model|as an ai|local (?:help|mode|only)|محلي(?:ا|ه)? فقط|مساعده محليه|وضع محلي|نموذج (?:لغوي|ذكاء)|مزود الخدمه|provider|fallback|api key|api error|quota|time[ -]?out|network error|failed to fetch|http \d|error \d|rate limit|server error|token limit|exception|stack trace|خطا (?:تقني|في الشبكه|في الخادم|الاتصال))/i.test(
    normal(raw),
  );
}
