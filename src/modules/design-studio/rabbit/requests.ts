import { hoodieColors } from "../editor/garment-parts";
import type { WorkspaceTheme } from "../types";
import { normal } from "./policy";
import { how, negate, advice } from "./intent";
import { colorIn } from "./preferences";
import type { Language, Decision } from "./dialog";

export type SiteCommand = { kind: "site" } & (
  | { setting: "language"; value: Language }
  | { setting: "theme"; value: WorkspaceTheme }
  | { setting: "hood"; value: "natural" | "hidden" }
);

// Social language is orthogonal to the command. Strip only complete praise
// clauses at the edges, never an expression inside wording or a quotation.
const praise =
  /^(?:(?:والله|عنجد|فعلا|يا اونيكس|يا سلام|يسلمو|انك|انت|كتير|جد) )*(?:كفو+|برافو|مبدع|رهيب|شاطر|عظمه|ممتاز|عاش|بطل|فنان|شغل (?:حلو|مرتب|ممتاز)|يسلم (?:هالذوق|ذوقك|ايديك|هالايدين)|احسنت|(?:nice|great|excellent|amazing|beautiful|lovely|good|awesome|wonderful|brilliant) (?:work|job|design)|well done|you (?:rock|nailed it|re amazing|are amazing)|love it)(?: (?:كتير|يا معلم|يا بطل|يا اونيكس|والله|عنجد|جد|يا زلمه|يا غالي|اونيكس|thanks|thank you))*$/;
export function social(raw: string) {
  const q = normal(raw);
  if (
    /🙄|🤡|[?؟]/u.test(raw) ||
    /(?:^| )(?:بس مو|مو|مش|سخريه|مزح|ما شاء الله عليك خرب|yeah right|sarcasm|sarcastic|as if|just kidding|not really)(?: |$)/.test(
      q,
    ) ||
    negate.test(q)
  )
    return;
  if (!/["'«»“”‘’]/.test(raw) && praise.test(q)) return { command: "" };
  // Preserve every character after a compliment, especially quoted wording.
  const prefix = raw.match(/^([^!،,؛.]+)[!،,؛.]+\s*(.+)$/u);
  if (prefix && !/["'«»“”‘’]/.test(prefix[1]!) && praise.test(normal(prefix[1]!)))
    return {
      command: prefix[2]!
        .replace(/^(?:and |و(?=غير|غيّر|خلي|خلّي|ضيف|اجعل|حط|بدل|لون))/i, "")
        .trim(),
    };
  if (
    /["'«»“”‘’]/.test(raw) ||
    /(?:^| )(?:اكتب|اكتبلي|كتبلي|write|type|print|text says|قول)(?: |$)/.test(q)
  )
    return;
  const parts = raw
    .trim()
    .split(
      /(?:[!،,؛.]+\s*|\s+(?:and\s+|و(?=غير|غيّر|خلي|خلّي|ضيف|اجعل|حط|بدل|لون|كفو|يسلم)|ثم\s+))+/iu,
    )
    .filter(Boolean);
  if (parts.length > 1) {
    const keep = parts.filter((s) => !praise.test(normal(s)));
    if (keep.length < parts.length)
      return {
        command: keep
          .join(" ")
          .replace(/^(?:and |و(?=غير|غيّر|خلي|خلّي|ضيف|اجعل|حط|بدل|لون))/i, "")
          .trim(),
      };
  }
  const m = q.match(
    /^(.+?) ((?:please |لو سمحت )?(?:غير|خلي|حط|ضيف|بدل|اجعل|لون|switch|change|set|make|add|enable|turn) .+)$/,
  );
  if (m && praise.test(m[1]!)) return { command: m[2]! };
}

export const thanks = [
  ["يسلم ذوقك! فرحتني.", "Thank you! You made my day."],
  ["الله يسعدك، مبسوط إنّه عجبك!", "Glad you like it!"],
  ["تسلم! حلو نشتغل سوا.", "Thanks! I love designing with you."],
] as const;
const action =
  /^(?:افتح|غير|بدل|حول|انتقل|فعل|شغل|حط|خلي|اجعل|اختار|اختر|طبق|لون|الغي|اضبط|بدي|عايز|حوله|انقل|اعرض|اظهر|اخف|اخفي|خب|خبي|شيل|رجع|ورجي|بين|switch|turn|change|set|enable|choose|select|make|use|apply|go|put|paint|colou?r|recolou?r|hide|show|restore|remove|bring back|i want|i d like)(?:لي|ها|ه)?(?: |$)/;
const layer =
  /(?:^| )(?:هال|ال|لل)?(?:نص|كلمه|عباره|كتابه|خط|عنصر|طبقه|شكل|رسمه|تاج|دائره|نجمه|صوره|شعار|محدد|لونه|لونها|خليه|خليها|it|this|that|text|artwork|font|layer|object|element|selection|selected|word|shape|image|photo|picture|logo|crown|sticker)(?: |$)/;
const fabric = /هودي|قماش|\b(?:hoodie|sweatshirt|garment|fabric)\b/;
const website =
  /موقع|البرنامج|الواجهه|التطبيق|ثيم|المظهر|الوضع|مود |النمط|\b(?:web ?site|site|app|interface|theme|mode|studio|appearance|ui)\b/;
const arabic = /(?:^| )(?:ل|بال|لل|ال|ب)?عربيه?(?: |$)|\barabic\b/;
const english = /(?:^| )(?:ل|بال|لل|ال|ب)?ان[جكغ]ليزيه?(?: |$)|\benglish\b/;
export function request(
  input: string,
  ar: boolean,
  pendingInk: boolean,
): SiteCommand | Decision | undefined {
  const q = normal(input)
    .replace(
      /^(?:(?:لو سمحت|من فضلك|please|can you|could you|would you|يا اونيكس|ممكن|فيك|ياريت|kindly) )+/,
      "",
    )
    .replace(/^ت(?=غير|بدل|حول|خلي|حط)/, "")
    .replace(/ (?:لو سمحت|من فضلك|please|يا معلم|يا اونيكس)$/, "");
  const say = (a: string, b: string): Decision => ({ kind: "say", reply: ar ? a : b });
  const guide = (target: Extract<Decision, { kind: "guide" }>["target"]): Decision => ({
    kind: "guide",
    target,
  });
  const prompt =
    how.test(q) ||
    advice.test(q) ||
    /[?؟]/.test(input) ||
    /^(?:هل|شو|ايش|اين|ماذا|ليش|what|is|do|does|why|which) /.test(q);
  if (
    !q ||
    negate.test(q) ||
    /مفضل|favou?rite|تذكر|remember|لغتي|i prefer|preferred|بحب احكي|بفضل|خاطبني|احكي معي|تكلم معي|رد علي|speak to me|talk to me/.test(
      q,
    )
  )
    return;
  const verb = action.test(q);
  const site = website.test(q);
  const language = /لغه|\blanguage\b/.test(q);
  const color = colorIn(input);
  const object = layer.test(q);
  const cloth = fabric.test(q);
  const arab = arabic.test(q),
    eng = english.test(q);
  if (
    !object &&
    !cloth &&
    (language ||
      (site && (arab || eng)) ||
      (/^(?:switch to|حول ل|حول الي) /.test(q) && (arab || eng)))
  ) {
    if (prompt || !verb || arab === eng) return guide("language");
    return { kind: "site", setting: "language", value: arab ? "ar" : "en" };
  }
  const light = /فاتح|نهاري|مضيء|لايت|\blight\b/.test(q);
  const dark = /غامق|داكن|ليلي|مظلم|دارك|\bdark\b/.test(q);
  const main = /رييسي|افتراضي|اساسي|اصلي|\b(?:main|default|original)\b/.test(q);
  if (
    !object &&
    !cloth &&
    (site || /^(?:go|switch to|enable) (?:dark|light)$/.test(q)) &&
    (light || dark || main || color || /ثيم|المظهر|الوضع|theme|appearance/.test(q))
  ) {
    if (color)
      return say(
        "مظهر الموقع متاح بالأساسي والفاتح والداكن. أي واحد بتحب؟",
        "The site offers Main, Light and Dark. Which would you like?",
      );
    if (prompt || !verb || Number(light) + Number(dark) + Number(main) !== 1)
      return guide(light ? "light" : dark ? "dark" : "appearance");
    return { kind: "site", setting: "theme", value: light ? "light" : dark ? "dark" : "main" };
  }
  if (
    /طاقيه|قبعه|\bhood\b/.test(q) &&
    !/(?:your|my rabbit|البس|طاقيتك|قبعتك|الارنب|طبقه|انقل|نقل|move|transfer|layer|artwork|text)/.test(
      q,
    )
  ) {
    const hide = /^(?:اخف|خب|شيل|ازل|hide|remove)/.test(q);
    const show = /^(?:اظهر|بين|رجع|اعرض|ورجي|show|restore|bring back)/.test(q);
    if ((hide || show) && (cloth || /الخلف|الظهر|back|rear|اخف|اظهر|hide|show/.test(q)))
      return prompt
        ? guide("hoodGuide")
        : { kind: "site", setting: "hood", value: hide ? "hidden" : "natural" };
  }
  if (
    /(?:فلاتر|فلتر|فيلتر|مرشح الصوره|تاثيرات (?:علي |ل)?الصور|(?:image|photo|picture) effects|\bfilters?\b)/.test(
      q,
    )
  )
    return guide("pixels");
  if (
    /(?:الصفحه|صفحه|للموقع|الرئيسيه|page|browser|homepage)/.test(q) &&
    /رجع|عود|back|previous|navigate/.test(q)
  )
    return say(
      "استخدم زر الرجوع في المتصفح للتنقّل بين الصفحات. ما غيّرت التصميم.",
      "Use the browser Back button for page navigation. Your design is unchanged.",
    );
  const undo =
    /^(?:(?:اعمل|نفذ|project|please) )?(?:تراجع|رجعها|رجعه|رجع(?:ه|ها) (?:متل|مثل|زي) ما كان(?:ت)?|put it back|(?:تراجع|ارجع|رجع|عود|ارجعني)(?: (?:عن|لي|خطوه|واحده|اخر|تعديل|تغيير|الاخير|السابق|لورا|للورا|للخلف|للاخر|لورا شوي|للوراء|الي الوراء|الخطوه|التعديل|العمليه|خطوه واحده))+|(?:undo|revert)(?: (?:the|my|last|previous|one|edit|action|step|change|that|it))*|go (?:(?:a|one) step back|back (?:a|one) step))$/;
  const redo =
    /^(?:اعاده|redo(?: (?:the|my|last|previous|one|edit|action|step|change|that|it))*|(?:اعد|اعاده|كرر|رجع)(?: (?:اخر|التعديل|التغيير|تعديل|تطبيق|الاخير|المتراجع عنه|الخطوه|اللي تراجعت عنه|التراجع|الي لغيتو))+|الغ التراجع)$/;
  if (redo.test(q) || undo.test(q)) {
    const r = redo.test(q);
    if (prompt) return guide(r ? "redoEdit" : "undo");
    return { kind: "command", command: { history: r ? "redo" : "undo" } };
  }
  if (
    color &&
    !site &&
    !object &&
    !pendingInk &&
    !prompt &&
    !/["«»”]|(?:^| )(?:قول|اسم|بكتب|بنصح|احب|بحب|like|love|prefer|named|called)(?: |$)/.test(
      input.toLowerCase(),
    )
  ) {
    const words = q.replace(
      /^(?:(?:غير|بدل|خلي|حط|اجعل|اختار|لون|بدي|عايز|اختر|اللون|للون|باللون|الي|ل|ليصير|لونه|لللون|make|it s|choose|a|the|colou?r|switch|change|paint|set|to|please|go|with|use|i want|i d like) )+/,
      "",
    );
    const simple =
      (!!colorIn(words) && words.split(" ").length === 1) ||
      /^#[0-9a-f]{6}$/i.test(input.trim()) ||
      words === "sky blue";
    const shade = light || dark || /كاشف|باهت|pastel|bright|deep/.test(q);
    if (simple || ((cloth || shade) && (verb || !cloth) && !/add|insert|ارسم|ضيف|صمم/.test(q))) {
      const match = hoodieColors.find((key) => key === color.key);
      if (match && !shade) return { kind: "command", command: { color: match } };
      return say(
        "ألوان الهودي المتاحة أسود وأبيض وأزرق. أي لون بتحب؟",
        "Hoodie colors are black, white and blue. Which would you like?",
      );
    }
  }
}
