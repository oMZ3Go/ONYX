import { normal } from "./policy";

export const noPrice = (ar: boolean) =>
  ar
    ? "السعر لسا غير متاح. فيك تراجع التصميم والمقاسات."
    : "Pricing isn’t available yet. You can review your design and sizes.";

const currencies =
  /\p{Sc}|(?:^|[^a-z])(?:usd|eur|gbp|dh|rs|inr|chf|rub|cny|jpy|bhd|omr|dhs|syp|sar|aed|egp|cad|aud|jod|qar|kwd|iqd|dollars?|bucks?|euros?|pounds?|cents?|riyals?|dirhams?|liras?|dinar[s]?)(?![a-z])|دولار|لير[اه]|(?:^| )ل س(?: |$)|ريال|جنيه|درهم|يورو|دينار|فلس(?: |$)|شيكل|تومان|هلله|روبيه|فرنك|ج د(?: |$)|ر س(?: |$)/iu;
const financial =
  /سعر|اسعار|تكلف|تكاليف|ثمن|بكم(?: |$)|بقديش|قديش حق|كم حق|كم بيطلع|كم ادفع|كم تدفع|بكام|بشقد|حق الهودي|قديش (?:بدي ادفع|بيطلع|بتطلع|بيكلف|الحساب|الهودي|القطعه)|تسعير|مصاري|المبلغ|شو الحساب|كام الحساب|كم الحساب|حسابي كم|\b(?:prices?|priced|pricing|costs?|costing|subtotal|discount|how much (?!larger|bigger|smaller|stretch|should i|can i)|payable|fee[s]?|budget|price tag|price range|total is|comes to|will be charged|quotation|worth|total due|payment amount|give me a quote)\b/iu;

export function asksPrice(raw: string, follow = false) {
  const q = normal(raw);
  return (
    financial.test(q) ||
    currencies.test(q) ||
    /\p{Sc}/u.test(raw) ||
    /^(?:قديش|قديش حقو|كم حقه|كم رح ادفع|how much|كم بطلع|كم الحساب|what s the total)$/.test(q) ||
    (follow &&
      /^(?:طيب |و |what about |and |so )?(?:و?لو|و?اذا|و?ل?قطعتين|و?لثلاث|مع |بدون |و?قديش|كم|for |if |is it |what if |two|three|\d)/.test(
        q,
      ))
  );
}

// No quote channel exists in chat. Treat even restored messages and model
// suggestions as untrusted. Only keep numeric notation with a non-money use.
export function unsafeAmount(raw: string) {
  const text = raw
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15));
  const q = normal(text);
  if (currencies.test(text) || currencies.test(q)) return true;
  if (
    financial.test(q) &&
    !/غير متاح|مو متاح|غير محدد|unavailable|isn t available|not available/.test(q)
  )
    return true;
  const rest = text
    .replace(/#[\da-f]{6}\b/gi, "")
    .replace(
      /(?:\d+(?:[.,]\d+)?\s*[x×*–-]\s*)?\d+(?:[.,]\d+)?\s*(?:[%٪°]|(?:px|cm|mm|pt|dpi|inches|pixels?|degrees?|units?|pcs|pieces?|hoodies?|items?|copies|layers?|sizes?|steps?|seconds?|percent)\b|بكسل|سم|مم|درجة|درجات|قطع|نسخ|طبقات|مقاسات|ثوان)/giu,
      "",
    )
    .replace(
      /(?:step|layer|quantity|qty|size|angle|width|height|خطوة|طبقة|الكمية|مقاس|زاوية|العرض|الارتفاع)\s*[:#]?\s*\d+(?:[.,]\d+)?/giu,
      "",
    )
    .replace(/(?:^|\n)\s*\d[.)]\s+/g, "");
  return /\p{N}/u.test(rest);
}
