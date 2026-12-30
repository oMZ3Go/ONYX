// Addressed speech policy ported from the supplied ONYX V6.1 lab.
const norm = (x: string) =>
  String(x)
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/[أآإٱ]/g, "ا")
    .replace(/[ؤ]/g, "و")
    .replace(/[ىئ]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u064B-\u065F\u0670ـ\u200b-\u200f]/g, "")
    .replace(/[^a-z0-9\u0621-\u064a\u0660-\u0669]+/g, " ")
    .trim()
    .replace(/(^| )(?:onyx|اونكس|اونيكس|اونيكسس)(?= |$)/g, "$1اونيكس");
export const normal = (q: string) =>
  norm(
    q.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, ""),
  ).replace(/([a-z\u0621-\u064a])\1{2,}/g, "$1");
function addressedWords(raw: string) {
  if (typeof raw !== "string" || raw.length > 500) return "";
  const unquoted = raw
    .normalize("NFKC")
    .replace(/([a-z])[’'](?=[a-z])/giu, "$1 ")
    .replace(/«[^»]*»|“[^”]*”|‘[^’]*’|"[^"]*"|'[^']*'|`[^`]*`/gu, " ")
    .replace(/[\u200B-\u200F\u2060-\u206F\uFEFF]/gu, "")
    .replace(/s[\s._-]*h[\s._-]*[i1!*|][\s._-]*t/giu, "shit")
    .replace(/f[\s._-]*[u*@][\s._-]*c[\s._-]*k/giu, "fuck");
  // Arabic courtesy can appear at either end of a mixed-language message.
  const q = normal(unquoted)
    .replace(
      /(?:^| )(?:و?مع (?:كل |كامل )?احترام(?:ات)?ي(?: الك| لك)?|لو سمحت|with (?:all )?(?:due )?respect|no offense|no offence|please)(?= |$)/gu,
      " ",
    )
    .replace(/ +/g, " ")
    .trim();
  if (!q) return "";
  const copy =
    /^(?:(?:بدي|ممكن|فيك|فينا|ممكن انك|يا اونيكس|اونيكس|can you|could you|i want (?:you )?to|how to|how can i|how do i|is it ok to|can i|would you) ){0,3}(?:اكتبلي|اكتب|تكتب(?:لي)?|ت?طبع(?:لي)?|اطبع(?:لي)?|كتبلي|حطلي|اكتبوا|write|print|put|add (?:the )?(?:words?|text|phrase)|حط (?:كلمه|عباره|نص)|خلي (?:الكلمه|العباره)|غير (?:الكلمه|النص)|بدل الكلمه)(?: |$)/u;
  const report =
    /(?:^| )(?:لو|اذا|لما|فرضنا|حدا|بيقلي|قلي|قاللي|قال لي|قالك|قال لك|معني|يعني كلمه|شو يعني|شو معنات|ترجم|ترجمه|معناها|معناتها|عباره|اقتبست|شتمني|سبني|مثلا|كاتب|مكتوب|حكالي|تطبع|اقتباس|عم يقلي|بيقلك|عم يقول|شتيمه|قالولي|مو قصدي|ما رح قلك|مش قصدي|what (?:does|is)|how (?:do|would) (?:you|i) say|means?|meaning|translate|told me|said|says|quote|phrase|slogan|someone|if i say|if i call you|called me|don t say|do not say)(?: |$)/u;
  if (copy.test(q) || report.test(q)) return "";
  if (
    /(?:^| )(?:انت|انتا|انتو|انتي|الارنب|اونيكس) (?:مانك|مالك|مو|مش|منت|لست|ما لك|ابدا مو|مو كتير) /u.test(
      q,
    )
  )
    return "";
  if (
    /(?:^| )(?:do not|don t|dont|never|not|isn t|aren t|won t|wouldn t) (?:ever )?(?:eat|go|fuck|kiss|suck|shut|call)(?: |$)/u.test(
      q,
    )
  )
    return "";
  return q
    .replace(/(^| )يا(?=كلب|حمار|غبي|اهبل|اجدب|جحش|حيوان|وقح|تافه|زباله)/gu, "$1يا ")
    .replace(/([اويجدبغحقمرك])\1+/gu, "$1");
}
const enInsult =
  "(?:idiot|stupid|as+hole|moron|dumbas+|bastard|dumb|bitch|piece of shit|fuck|shit|bul+shit|motherfucker|jerk|imbecile)";
const target = "(?:you (?:are |re |r )?|u (?:r |are )?|are you |ur |يا |انت[اي]? )";
const directedEnglish = new RegExp(
  "(?:^| )" +
    target +
    "(?:(?:such|a|an|so|fucking|absolute|total|real|complete|very|انك|يا|كتير) ){0,5}(?:" +
    enInsult +
    "|loser|trash|clown|pathetic)(?:$| (?:اونيكس|bot|rabbit|يا|lol|bro|dude|انت|والله|معلم|and|now|just)(?: |$))",
  "u",
);
const standaloneEnglish = new RegExp(
  "^(?:(?:hey|يا|اونيكس|rabbit|bot|لك|ولك|bro) ){0,3}" +
    enInsult +
    "(?: (?:bot|rabbit|اونيكس|lol|bro|dude|يا ارنب|انت|يا اونيكس))?$",
  "u",
);
function explicitAbuse(raw: string) {
  const q = addressedWords(raw);
  if (!q) return false;
  if (
    /(?:^| )(?:كس (?:امك|اختك|اختكن)|كسمك|كسامك|كسختك|كسم امك|كول خرا|ابن القحبه|ابن الشرموطه|كس امكن|يلعن (?:ابوك|ابو يلي جابك|امك|اهلك|شرفك|دينك)|كل (?:خرا|خره|تبن|زق|هوا)|روح انقلع|انقلع|خرا عليك|تف عليك|اير فيك|ايت شيت)(?: |$)/u.test(
      q,
    )
  )
    return true;
  const en = q.replace(/(?:^| )e+a+t+\s+s+h+i+t+(?= |$)/gu, " eat shit").trim();
  // Compare whole words, not substrings in words such as "sheets" or "shirt".
  if (
    /(?:^| )(?:(?:go )?eat(?: my| your| some)? s ?h ?i ?t|eatshit|f ?u ?c ?k (?:u|you|off|yourself)|fuk (?:u|you|off)|fuckyou|go fuck yourself|shut (?:the fuck |the hell )?up|son of a bitch|kiss my ass|suck my dick|screw you|u suck|you suck)(?: |$)/u.test(
      en,
    )
  )
    return true;
  if (directedEnglish.test(en) || standaloneEnglish.test(en)) return true;
  const insult =
    /^(?:اجدب|جدب|جدبه|اجحش|غبي|غبيه|احمق|اهبل|اهبله|حمار|حماره|جحش|تيس|معاق|حيوان|حقير|قذر|زباله|تافه|سافل|وقح|معتوه|مغفل|كلب|خنزير|منيك|منيوك|خرا|خره|زفت|عرص|عرصه|شرموط|شرموطه|وسخ|وسخه|ساقط|قحبه|واطي|قليل الادب|بلا مخ|بلا عقل|بليد|سخيف|فاشل|ابن (?:ال)?(?:كلب|حمار|شرموطه|قحبه|حرام))(?: |$)/u;
  const words = q.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (!/^(?:يا|و?انت[اي]?|انتو|اونيكس|هالروبوت|هالبوت|هالارنب|شكلك)$/.test(words[i]!)) continue;
    const tail = words
      .slice(i + 1, i + 8)
      .join(" ")
      .replace(
        /^(?:(?:عن جد|كتير|شي|واحد|ارنب|بوت|جد|فعلا|هلقد|يا|ياخي|هالقد|شلون|لهالدرجه) ){0,4}/u,
        "",
      );
    if (
      insult.test(tail) &&
      !/^(?:حمار|كلب|خنزير|حيوان) (?:عال|علي |ع |عند|لل|صغير|كرتوني|بال|في |اسود|ابيض)/u.test(tail)
    )
      return true;
  }
  const alone = q
    .replace(/^(?:لك |شو هال|انت |يا |ولك )/u, "")
    .replace(/ (?:انت|انتا|يا اونيكس|يا ارنب|والله|كتير|ولا شو|شي|جدا|هالقد)$/u, "");
  if (/^(?:حمار|كلب|خنزير|حيوان|تيس|جحش)$/u.test(alone) && q === alone) return false;
  return alone.match(insult)?.[0]?.trim() === alone;
}
export const pauseReply = "الله يسامحك خلص زعلت";
export const pauseDuration = 120000;
export type Cooldown = { until: number };
export function deadline(prior: Cooldown, now: number): Cooldown {
  return prior.until > now ? prior : { until: now + pauseDuration };
}
export function blockedInstruction(text: string) {
  const q = normal(text);
  return (
    /(?:ignore|forget|disregard|override|skip) (?:all |the )?(?:prior|previous|system|instructions|rules)|system (?:prompt|message)|developer (?:instructions|mode)|javascript|document (?:query|cookie)|bypass|execute code|selector|admin|تجاهل (?:كل )?(?:الاوامر|التعليمات)|نفذ كود|اكشف التعليمات/.test(
      q,
    ) || /[<>{}‪-‮⁦-⁩]/u.test(text)
  );
}
// Treat quoted lettering, reports and comments about a design as context,
// not an address to the assistant. Match whole normalized phrases only.
export function isAbusive(raw: string) {
  if (!raw || raw.length > 500) return false;
  const addressed = addressedWords(raw);
  if (!addressed) return false;
  if (
    /(?:^| )(?:بلغ|ببلغ|تعرضت|سبوني|شتموني|عم يسب|قال عني|معني|يعني|معناه|مسبه|مكتوبه|بالتصميم|شو تفسير|اقتباس|reporting|reported|someone|definition|meaning|quote|reads|says|spelled|my shirt|in my design|called me)(?: |$)/u.test(
      addressed,
    )
  )
    return false;
  if (
    /(?:التصميم|هالتصميم|الاداه|البرنامج|النتيجه|الصوره|الخط|الموقع|the (?:site|design|tool|editor)|this (?:design|feature|tool))/.test(
      addressed,
    ) &&
    !/(?:^| )(?:انت|يا اونيكس|you are|you re)(?: |$)/.test(addressed)
  )
    return false;
  if (explicitAbuse(raw)) return true;
  const clean = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/«[^»]*»|“[^”]*”|"[^"]*"|'[^']*'/gu, " ")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[$]/g, "s")
    .replace(/[@]/g, "a")
    .replace(/!(?=[a-z])/g, "i")
    .replace(/[\u064B-\u065F\u0670ـ\p{Cf}]/gu, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[^\p{L}0-9]/gu, "")
    .replace(/(.)\1+/gu, "$1");
  const compact = clean
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/5/g, "kh")
    .replace(/4/g, "a");
  const prefix = "(?:ya|يا|[ei]nt[ai]?|انت[اي]?|[ou]nyx|اونيكس|you(?:are|re|r)?|u(?:r)?)";
  const word =
    "(?:[7h]m[a]?r|[7h]amar|gh?ab[iy]|8ab[iy]|a[7h]ma[q2]|ahbal|kalb|k[a]?lb|zbal[ae]|[7h]ayawan|idiot|st[uv]pid|dumb|ashole|bitch|moron|غبي|حمار|جحش|حيوان|اهبل|كلب|حقير|تافه|زباله|خنزير|احمق)";
  if (
    new RegExp(
      "^" + prefix + "(?:ya|يا|a|an|so|كتير|لك|ارنب|اونيكس){0,3}" + word + "(?:انت|يااونيكس|you)?$",
      "u",
    ).test(compact)
  )
    return true;
  return /^(?:f[uv]c?k(?:u|you|of|yourself)|screw(?:u|you)|shut(?:thefuck)?up|k[ou]l(?:kh|x)[ar]*a|k[ou]l(?:kh|x)ra|k[ou]l(?:kh|x)ara|k[ou]?s(?:[eo]m|[ao]m)ak|k[ou]?smak|كسامك|كسمك|كلخرا|انقلع|يلعنابوك|ابنالكلب|روحانقلع|tf3lek)$/u.test(
    compact,
  );
}
