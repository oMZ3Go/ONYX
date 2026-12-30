import type { EditorController } from "../editor/controller";
import { textFonts } from "../editor/text-fonts";
import { catalogMatch, has, ordinal, type Query, type LayerEdit } from "./layers";
import { colorIn, type Preferences } from "./preferences";
import { normal } from "./policy";
import { wording, type Decision, type Language } from "./dialog";
import type { Side } from "./bridge";

export const yes =
  /^(?:اي|ايوه|نعم|اه|تمام|اكيد|اوك|يلا|نفذ|موافق|اكد|احذف|طبقها|yes|yep|sure|yeah|ok|okay|confirm|do it|go ahead|apply it)(?: احذف| يلا| please)?$/;
export const no = /^(?:لا|بلاها|الغاء|الغي|الغيها|no|cancel|never mind|nevermind|discard)$/;
export const more =
  /^(?:كمان(?: شويه?)?|شوي كمان|زياده شوي|مره تانيه|again|a (?:bit|little) more|more|do that again)$/;
export const advice =
  /(?:^| )(?:اقترح|اقتراح|افكار|فكره|صمملي|ابدع|تنصح|بتنصح|رايك|بيناسب|بيلبق|بتقترح|تناسق|نسقلي|الهمني|كيف (?:اخلي|اجمع|اوازن)|suggest|ideas?|recommend|advice|inspire|brainstorm|concept|style tips|look good|would suit|what goes|what .* works|pair|palette|creative|design for|should i|what if|help me design|design me)(?: |$)/;
export const negate =
  /(?:^| )(?:لا|بلا|بدون|ما بدي|ما (?:ت[^ ]+|ب[^ ]+|بدنا)|مش عايز|مو لازم|من غير|لات(?:حذف|غير|ضيف|عدل)|do not|don t|dont|never|not|without|avoid|except|unless|if|لو اني)(?: |$)/;
export const how =
  /(?:^| )(?:كيف|شلون|ازاي|ازاى|وين|فين|كيفيه|كيفني|علمني|دلني|اشرح|طريقه|هل (?:اقدر|يمكنني|فيني)|فيني|بقدر|اقدر|how|where|why|explain|show me how|teach me|can i|could i|is it possible|what happens)(?: |$)/;
export const capability =
  /^(?:هل (?:تستطيع|بتقدر|تقدر|ممكن)|can you (?:actually |also )?(?:edit|create|add|delete|move|resize|change|rotate) (?:layers|objects|text|shapes|images|stickers)|بتقدر (?:تضيف|تعدل|تحذف) (?:صور|نصوص|طبقات|اشكال))$/;
const quoted = /«([^»]*)»|“([^”]*)”|"([^"]*)"|‘([^’]*)’|(?:^|\s)'([^']*)'/u;
const numberText = (s: string) =>
  s
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/٫/g, ".")
    .replace(/٪/g, "%");
function sideIn(q: string): Side | undefined {
  return /(?:^| )(?:عال|لل|بال|ال|ل|ع)?(?:ظهر|ضهر|خلف|خلفيه|back)(?: |$)/.test(q)
    ? "back"
    : /(?:^| )(?:عال|لل|بال|ال|ل|ع)?(?:صدر|امام|قدام|اماميه|front)(?: |$)/.test(q)
      ? "front"
      : undefined;
}
const fontAliases: Record<string, string> = {
  اميري: "amiri",
  الاميري: "amiri",
  اسكندريه: "alexandria",
  الكسندريا: "alexandria",
  كايرو: "cairo",
  القاهره: "cairo",
  انتر: "inter",
  اوزوالد: "oswald",
  "ريم كوفي": "reem-kufi",
  نوتو: "noto-sans-arabic",
};
const normalizeFont = (q: string) =>
  q.replace(/(?:^| )(?:ل|ب)(?=اميري|اسكندريه|كايرو|انتر|اوزوالد|الكسندريا|[a-z])/g, " ");
export function fontIn(q: string) {
  const words = normalizeFont(q);
  return (
    textFonts.find((f) => has(words, f.name))?.id ??
    Object.entries(fontAliases).find(([alias]) => has(words, alias))?.[1]
  );
}
export function payload(raw: string) {
  const start = raw.replace(
    /^(?:(?:لو سمحت|من فضلك|بدي|ممكن|please|can you|could you|would you)\s+)+/iu,
    "",
  );
  const prefix = start.match(
    /^(?:(?:حط|ضيف|ضف|[أا]ض[يف]+|اعمل|[أا]نش[ئء]|[أا]عمل)(?:لي)?\s+(?:لي\s+)?(?:نص(?:اً?)?|كلم[ةه]|عبار[ةه])(?:\s+(?:و\s*)?(?:[أا]كتب(?:لي)?|كتبلي)(?:\s+(?:فيه|عليه|فيها|عليها))?|\s+(?:مكتوب فيه|بيقول|يقول|فيه))?|(?:[اأ]كتب(?:لي)?|كتبلي)(?:\s+(?:لي|عبار[هة]|كلم[هة]|نص)){0,2}|(?:add|insert|put|create)\s+(?:a |the )?(?:text(?: layer)?|word|phrase|slogan)(?:\s+(?:that says|saying|reading|with))?|(?:write|type|print)(?:\s+(?:the )?(?:phrase|word|text))?)(?:\s*[:：]\s*|\s+|$)/iu,
  );
  const replace = start.match(
    /^(?:(?:غيّ?ر|بدّ?ل|عدل|عدّل|استبدل|خلي|خلّي)\s+(?:هال|ال)(?:نص|كلم[هة]|عبار[هة])(?:\s+(?:المحدد|المحددة))?\s+(?:إلى\s+|الى\s+|ليصير\s+|لـ?|بـ?)|(?:change|set|replace|edit)\s+(?:(?:the|selected|this|my)\s+)*(?:text|wording|slogan|word)(?:\s+content)?\s+(?:to|with|so it says|to read)\s+)/iu,
  );
  const match = prefix ?? replace;
  if (!match) return;
  const rest = start.slice(match[0].length).trim();
  if (
    replace &&
    !quoted.test(rest) &&
    (colorIn(rest) ||
      /^(?:لوني المفضل|اللون المفضل|my favou?rite colou?r|خط|ليمين|ليسار|اكبر|اصغر|bold|larger|smaller|bigger|the back|the front)/.test(
        normal(rest),
      ) ||
      fontIn(normal(rest)))
  )
    return;
  const quotedText = rest.match(quoted);
  const text = quotedText
    ? (quotedText.slice(1).find((x) => x !== undefined) ?? "")
    : wording(rest);
  return { text, replace: !!replace, options: quotedText ? rest.replace(quoted, " ") : "" };
}
export type Need =
  | "text"
  | "ink"
  | "font"
  | "size"
  | "upload"
  | "motion"
  | "fabric"
  | "opacity"
  | "angle"
  | "shape"
  | "sticker";
export type Interpretation =
  { query: Query } | { decision: Decision; need?: Need; resume?: string };
export function interpretEdit(
  raw: string,
  controller: EditorController,
  prefs: Preferences,
  lang: Language,
): Interpretation | undefined {
  const ar = lang === "ar";
  const tell = (a: string, b: string, need?: Need): Interpretation => ({
    decision: { kind: "say", reply: ar ? a : b },
    need,
    resume: need ? raw : undefined,
  });
  const data = payload(raw);
  const quote = raw.match(quoted);
  const arg = !data ? quote?.slice(1).find((x) => x !== undefined) : undefined;
  const fontValue =
    arg &&
    /(?:الخط|بخط|خط|font|typeface)(?: (?:الي|to))?$/.test(normal(raw.slice(0, quote?.index))) &&
    fontIn(normal(arg));
  const name = fontValue ? undefined : arg;
  const source = numberText(data ? data.options : fontValue ? raw : raw.replace(quoted, " "));
  let q = normal(source)
    .replace(
      /^(?:(?:يا اونيكس|اونيكس|لو سمحت|من فضلك|ممكن|فيك|بدي|عايز|عاوز|ابغي|ابغى|ياريت|please|can you|could you|would you|will you|i want you to|i d like you to|kindly) )+/,
      "",
    )
    .replace(/^ت(?=ضيف|حرك|كبر|صغر|غير|عدل|خلي|دور|لون|شيل)/, "")
    .replace(/^تحذف/, "احذف")
    .replace(
      /(?:^| )و(?=حرك|خلي|غير|كبر|صغر|لف|دور|لون|زح|نزل|ارفع|وسط|حط|صير|انقل|عدل|انسخ|اخفي|امسح|احذف)/g,
      " ",
    )
    .trim();
  if (
    !data &&
    (!q ||
      how.test(q) ||
      negate.test(q) ||
      advice.test(q) ||
      /^(?:شو|مين|ما |متي|ليش|هل |ايش|what|when|who|is |do |did |tell |would it|why )/.test(q))
  )
    return;
  const e: LayerEdit = {};
  if (data) {
    if (!data.text) return tell("شو بدك أكتب؟", "What should it say?", "text");
    if (data.replace) e.wording = data.text;
    else e.create = { kind: "text", text: data.text };
  }
  const add =
    /^(?:اضيف|اضف|ضيف|ضف|حط|اعمل|ارسم|انشي|انشئ|ضع|نزل|اعطيني|ارفق)(?:لي)?(?: |$)|^(?:insert|add|draw|place|create|put|give me|make a|make an)(?: |$)/.test(
      q,
    );
  const art = catalogMatch(q, controller);
  const color = /لوني المفضل|باللون المفضل|my fav(?:ou?rite)? colou?r/.test(q)
    ? prefs.color && colorIn(prefs.color)
    : colorIn(source);
  const favorite = /لوني المفضل|باللون المفضل|my fav(?:ou?rite)? colou?r/.test(q);
  const verb =
    /^(?:كبر|صغر|وسع|قلص|حرك|زح|ارفع|نزل|ميل|دور|لف|اد[ر]|غير|لون|بدل|وقف|خلي|اجعل|حط|انقل|انسخ|كرر|احذف|امسح|شيل|حدد|اختار|اختر|اظهر|اظهر|اخف|ورجي|بين|طلع|قدم|رجع|ودي|وسط|حاذ|ضبط|عدل|خبي|خب|اعكس|ارسل|ارفع|رتب|زود|زيد|قلل|خفف)|^(?:make|move|nudge|shift|push|slide|grow|enlarge|shrink|scale|resize|reduce|increase|decrease|rotate|tilt|turn|set|change|paint|colou?r|recolou?r|replace|align|cent(?:er|re)|duplicate|copy|delete|remove|select|pick|hide|show|unhide|bring|send|raise|lower|put|adjust|switch|use|apply|edit|update|flip)(?: |$)/.test(
      q,
    );
  if (!data && !add && !verb) return;
  if (!data && /^ارفع (?:صوره|الصوره|صورتي|ملف|صوري)/.test(q) && !/فوق|اعلي|بكسل/.test(q))
    return { decision: { kind: "guide", target: "upload" } };
  if (
    !data &&
    /طاقيه|كبوش|كابيشون|كابوش|قبعه|\b(?:hood|hat)\b|\bbackground\b|ازاله الخلفيه|خلفيه الصوره|خلفيه من|(?:شيل|احذف) الخلفيه/.test(
      q,
    )
  )
    return;
  if (favorite && !color)
    return tell("شو لونك المفضّل حتى استخدمه؟", "Which favorite color should I use?", "ink");
  if (add && !data) {
    if (
      /(?: and | ثم | و)(?:add |draw |create |insert |ضيف |حط |ارسم )?(?:a |an )?(?:دائره|مربع|تاج|تنين|ملصق|نص|شكل|نجمه|circle|square|crown|dragon|text|shape|sticker|triangle|star)(?: |$)/.test(
        q,
      )
    )
      return tell(
        "خلّينا نضيف عنصر واحد بكل طلب، بأي واحد نبلّش؟",
        "Which element should I add first?",
      );
    const files = controller.uploads.getSnapshot();
    const uploaded = files.filter((f) =>
      name !== undefined
        ? f.name === name
        : has(q, f.name) || has(q, f.name.replace(/\.[^.]+$/, "")),
    );
    const explicitUpload = /مرفوع|رفعت|من الرفع|uploads?|uploaded/.test(q);
    if (uploaded.length || explicitUpload) {
      const pool = uploaded.length ? uploaded : files;
      const i = ordinal(q, pool.length) ?? (pool.length === 1 ? 0 : -1);
      const file = pool[i];
      if (
        !pool.length ||
        (!uploaded.length && /(?:named|اسمه|اسمها|png|jpe?g|webp)/.test(q)) ||
        (name && !uploaded.length) ||
        /جديد|جهازي|device|new (?:file|photo|image)|from my/.test(q)
      )
        return { decision: { kind: "guide", target: "upload" } };
      if (!file)
        return tell(
          "أي صورة مرفوعة؟ حدّد رقمها أو اسمها.",
          "Which upload? Give its name or number.",
          "upload",
        );
      e.create = { kind: "upload", id: file.record.id };
    } else if (art) e.create = art;
    else if (/صور|ملف|image|photo|picture|file|logo|شعار/.test(q))
      return { decision: { kind: "guide", target: "upload" } };
    else if (/ملصق|ستيكر|ستكر|sticker/.test(q))
      return tell(
        "أي ملصق؟ في برق ولهب وبوصلة.",
        "Which sticker? Try a bolt, flame or compass.",
        "sticker",
      );
    else if (/شكل|shape/.test(q))
      return tell(
        "أي شكل؟ دائرة أو مربع أو نجمة؟",
        "Which shape? Circle, square or star?",
        "shape",
      );
    else if (/(?:نص|text|عباره|كلمه)/.test(q) && name) e.create = { kind: "text", text: name };
    else if (!sideIn(q) && !color && !/وسط|center|يمين|يسار/.test(q)) return;
  }
  const face = sideIn(q);
  const garment = /هودي|قماش|\b(?:hoodie|fabric|garment|sweatshirt)\b/.test(q);
  const layer =
    /نص|رسمه|الشكل|عنصر|طبقه|محدد|كلمه|عباره|صوره|الخط|لونه|لونها|هال|هاد|هاي|خليه|خليها|\b(?:it|this|that|text|shape|artwork|layer|selected|image|element|selection|font|logo|sticker|item)\b/.test(
      q,
    ) ||
    art ||
    name;
  if (
    !data &&
    garment &&
    (layer || e.create) &&
    /(?:لون الهودي|hoodie colou?r|and (?:make|change) (?:the )?hoodie|وخلي الهودي|وغير الهودي)/.test(
      q,
    )
  )
    return tell(
      "خلّينا نفصل لون الهودي عن تعديل الطبقة، بأي واحد نبلّش؟",
      "Please separate the fabric and layer edits. Which comes first?",
    );
  if (
    !data &&
    !e.create &&
    garment &&
    !layer &&
    /لون|خلي|غير|make|change|colou?r|paint|switch|set|turn/.test(q)
  ) {
    if (!color)
      return tell(
        "أي لون للهودي، أسود أو أبيض أو أزرق؟",
        "Which fabric, black, white or blue?",
        "fabric",
      );
    if (color.key !== "blue" && color.key !== "white" && color.key !== "black")
      return tell(
        "ألوان الهودي المتاحة أسود وأبيض وأزرق.",
        "The hoodie comes in black, white or blue.",
      );
    return { decision: { kind: "command", command: { color: color.key } } };
  }
  if (!data && !e.create && /^(?:احذف|امسح|شيل|delete|remove)/.test(q)) {
    if (
      !layer &&
      !/^(?:احذفها|احذفه|امسحها|امسحه|شيلها|شيله|delete it|remove it)$/.test(q) &&
      !/حدد|هذ|المجمو|الكل|everything|objects?|all|these|them|items?/.test(q)
    )
      return;
    if (/(?: و| and | ثم | حرك| كبر| صغر| لون| اخفي| غير)/.test(q))
      return tell(
        "خلّينا نحدّد الطبقات المطلوب حذفها لوحدها.",
        "Please specify just the layers to delete.",
      );
    return { query: { q, name, side: face, edit: { op: "delete" } } };
  }
  if (
    /(?:^| )(?:امسح|احذف|delete|remove|blur|flip|اعكس|قص|crop|mirror|اقلب|اقفل|lock|unlock)(?: |$)/.test(
      q,
    )
  )
    return tell(
      "خلّينا نفصل هالطلب عن باقي التعديلات.",
      "Please ask for that operation separately.",
    );
  if (/^(?:حدد|اختار|اختر|select|pick)/.test(q)) e.op = "select";
  const duplicate = /^(?:كرر|انسخ|duplicate|copy)/.test(q);
  const order =
    /^(?:قدم|رجع|ارسل|bring|send|raise|lower)|\b(?:forward|backward|to (?:the )?(?:top|bottom))\b/.test(
      q,
    ) && !/رجعها (?:متل|مثل)|^رجعها$|رجع خطوه|رجع التعديل/.test(q);
  if (order) {
    if (/forward|قدم|raise/.test(q)) e.order = "forward";
    else if (/backward|lower|خطوه/.test(q)) e.order = "backward";
    else if (/للخلف|لورا|ورا|تحت|back|bottom/.test(q)) e.order = "back";
    else if (/للامام|المقدمه|لقدام|فوق|front|top/.test(q)) e.order = "front";
  }
  if (
    face &&
    !e.create &&
    !order &&
    (duplicate || /^(?:حط|انقل|ودي|خلي|move|put|place|transfer|send)/.test(q)) &&
    !/علي (?:ال)?(?:ظهر|صدر) .*?(?:يمين|يسار)|on (?:the )?(?:front|back) (?:to the )?(?:right|left)/.test(
      q,
    )
  ) {
    e.transfer = { op: duplicate ? "copy" : "move", side: face };
  } else if (duplicate) e.op = "duplicate";
  if (/^(?:اخف|خب|hide)/.test(q)) e.visible = false;
  if (/^(?:اظهر|بين|ورجي|unhide|show)/.test(q) && layer) e.visible = true;
  const opacity = /شفاف|عتامه|opacity|transparen/.test(q);
  if (opacity) {
    const n = source.match(
      /(?:شفافي?[ةه]|شفاف|عتام[ةه]|opacity|transparen\w*)[^0-9]{0,24}(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*%\s*(?:شفاف|opacity|transparen)/iu,
    );
    if (!n) return tell("شو نسبة العتامة؟", "What opacity percentage?", "opacity");
    const amount = Number(n[1] ?? n[2]) / 100;
    e.opacity = /transparen/.test(q) ? 1 - amount : amount;
  }
  const font = fontIn(q);
  const fontSize = q.match(/(?:حجم (?:ال)?خط|font size)(?: (?:الي|to))? (\d+)/)?.[1];
  if (fontSize) e.fontSize = Number(fontSize);
  if (font) e.font = font;
  else if (
    !fontSize &&
    /(?:^| )(?:الخط|ب?خط|font|typeface)(?: |$)/.test(q) &&
    (!e.create || e.create.kind === "text") &&
    !color &&
    !/حرك|كبر|صغر|دور|انسخ|حدد/.test(q)
  )
    return tell("أي خط؟ فينا نجرّب أميري أو Cairo.", "Which font? Try Inter or Oswald.", "font");
  if (/عريض|غامق|سميك|bold/.test(q)) e.bold = true;
  if (/رفيع|عادي|\bregular\b/.test(q)) e.bold = false;
  const resize =
    /(?:^| )(?:كبر|صغر|وسع|قلص|اكبر|اصغر|كبير|صغير|كبيره|صغيره|enlarge|shrink|grow|bigger|smaller|larger|resize|scale|increase|reduce|decrease)(?:لي|ه|ها|هم)?(?: |$)/.test(
      q,
    ) &&
    (!opacity || /كبر|صغر|resize|size|bigger|smaller/.test(q));
  const move =
    /حرك|زح|انقل|نزل|ارفع|(?:^| )ودي|\b(?:move|nudge|shift|push|slide|raise|lower)\b/.test(q);
  const rotate =
    /دور|لف(?:ه|ها)? |ميل|تدوير|\b(?:rotate|tilt|turn)\b/.test(q) &&
    (!color || /درج|rotate|tilt|دور|لف/.test(q));
  const right = /(?:^| )(?:لليمين|عاليمين|ليمين|يمين|اليمين|right)(?: |$)/.test(q),
    left = /(?:^| )(?:لليسار|عاليسار|ليسار|يسار|اليسار|شمال|للشمال|left)(?: |$)/.test(q);
  const up = /^(?:ارفع)(?:ها|ه)?(?: |$)|فوق|لاعلي|الاعلي|اعلي|\b(?:top|up|upwards?)\b/.test(q),
    down = /^نزل(?:ها|ه)?(?: |$)|تحت|لاسفل|الاسفل|\b(?:bottom|down|downwards?)\b/.test(q);
  if (/وسط|منتصف|بالنص|cent(?:er|re)|محاذ|حاذ|align/.test(q))
    e.align = right
      ? "right"
      : left
        ? "left"
        : up
          ? "top"
          : down
            ? "bottom"
            : /افقي|horizontal/.test(q)
              ? "x"
              : /عمودي|vertical/.test(q)
                ? "y"
                : "both";
  if (
    color &&
    e.op !== "select" &&
    (!duplicate || /خلي|لون|make|paint/.test(q)) &&
    (!move || /لون|خلي|paint|make|colou?r/.test(q))
  )
    e.ink = color.ink;
  if (
    !color &&
    !e.ink &&
    !opacity &&
    /(?:^| )(?:لون|غير لون|بدل لون|paint|colou?r|recolou?r)|(?:fill|colou?r|لونها|لونه)$/.test(q)
  )
    return tell("أي لون للعنصر؟", "Which layer color?", "ink");
  let percent = 0,
    dx = 0,
    dy = 0,
    degrees = 0;
  if (resize) {
    const value = source.match(/(\d+(?:\.\d+)?)\s*%/)?.[1];
    if (
      (!value && /\d/.test(q) && !rotate && !/px|بكسل/.test(q)) ||
      (!value && /resize|scale/.test(q))
    )
      return tell("قدّيش نغيّر الحجم بالنسبة المئوية؟", "By what percentage?", "size");
    percent =
      Number(value ?? (/شوي|bit|slightly|little/.test(q) ? 10 : 15)) *
      (/صغر|صغير|shrink|reduce|decrease|smaller/.test(q) ? -1 : 1);
    if (!percent || Math.abs(percent) > 90)
      return tell("اختار نسبة بين ١ و٩٠٪.", "Choose a change between 1 and 90%.", "size");
  }
  if (move && !e.align && !e.order && !e.transfer) {
    if ((right && left) || (up && down))
      return tell("حدّد اتجاه واحد للحركة.", "Which direction should it move?");
    if (!right && !left && !up && !down)
      return tell("بأي اتجاه نحرّكه؟", "Which way should it move?", "motion");
    const step = Number(
      source.match(/(\d+(?:\.\d+)?)\s*(?:بكسل|بيكسل|px|pixels?)/i)?.[1] ??
        (!resize && !rotate && !opacity ? q.match(/\d+/)?.[0] : undefined) ??
        12,
    );
    const ratio = !resize && !opacity && source.match(/(\d+(?:\.\d+)?)\s*%/);
    const space =
      controller.getSnapshot().project.sides[face ?? controller.getSnapshot().activeSide].space;
    const x = ratio ? (space.width * Number(ratio[1])) / 100 : step,
      y = ratio ? (space.height * Number(ratio[1])) / 100 : step;
    dx = right ? x : left ? -x : 0;
    dy = down ? y : up ? -y : 0;
  }
  if (rotate) {
    const amount = source.match(/(?:دوّ?ر|لف|ميل|rotate|tilt|turn)[^\d-]*(-?\d+(?:\.\d+)?)/iu)?.[1];
    if (!amount && !/شوي|bit|slightly|little/.test(q))
      return tell("كم درجة للدوران؟", "How many degrees?", "angle");
    degrees = Number(amount ?? 5) * (/عكس|يسار|counter|anti|left/.test(q) ? -1 : 1);
  }
  if (percent || dx || dy || degrees) e.transform = { op: "transform", percent, dx, dy, degrees };
  if (!Object.keys(e).length) return;

  if (e.create?.kind === "artwork" && e.ink)
    return tell(
      "ألوان الرسمة بتتغيّر من أداة استبدال اللون. فيك تضيفها بألوانها الأصلية.",
      "Recolor artwork with Replace Color. Try adding it in its original colors.",
    );
  if (e.op === "select" && Object.keys(e).length > 1) delete e.op;
  if (garment && layer && e.ink && !e.create && !favorite && /لون الهودي|hoodie colou?r/.test(q))
    return tell("قصدك لون القماش ولا العنصر؟", "Fabric or layer color?");
  if (e.create?.kind === "text" && name) q = q.replace(normal(name), "");
  if (e.wording) q = "text";
  return { query: { edit: e, q, name, side: e.transfer || order ? undefined : face } };
}
