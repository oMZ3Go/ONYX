import type { Destination, Language } from "../rabbit/dialog";

type Topic = {
  id: string;
  aliases: RegExp;
  answer: Record<Language, string>;
  source: string;
  tool?: Destination;
};
export const knowledgeVersion = 2;
// Only published, stable facts. Stock, quotes and dispatch dates require live services.
export const knowledge = [
  {
    id: "assistant",
    aliases:
      /^(?:(?:طيب|يا اونيكس|قل لي|قلي|ممكن اعرف|hey) )*(?:شو اسمك|ايش اسمك|ما اسمك|وش اسمك|اسمك ايه|مين (?:انت|انتي|حضرتك)|انت مين|انت شو|من انت|عرفني (?:علي |عن )?حالك|عرف عن نفسك|شو بناديك|شو ناديلك|who are you|what (?:s|is) your name|what should i call you|introduce yourself|tell me about yourself)(?: يا اونيكس| انت| يا ارنب| يا معلم| please)?$/,
    source: "Studio / Rabbit",
    answer: {
      ar: "أنا أونيكس، أرنب الاستوديو ورفيقك بالتصميم.",
      en: "I’m ONYX, your Studio rabbit and design companion.",
    },
  },
  {
    id: "team",
    aliases:
      /^(?:طيب |بدي اعرف |قل لي |ممكن اعرف |خبرني )?(?:(?:مين|من|شو اسماء|مين يلي|مين اللي) (?:هم |هنن |هو |هن |هما )?(?:ال)?(?:مسوول(?:ي|ين|ون)?|مسول(?:ي|ين|ون)?|اداره|مدير|اصحاب|مالك|ملاك|صاحب|موسس(?:ي|ين|ون)?|ورا|وراء|بيدير|يدير|اسس|عمل|انشا|فريق)(?: عن| علي|ين عن)? (?:شركه |براند |علامه |مشروع |منصه )?اونيكس|who (?:is |s |are )?(?:the )?(?:owner[s]?|managers?|team|people|founders?|co founders?|in charge|responsible|behind|runs|owns|leads|manages|built|made)(?: of| at| for| behind)? (?:the )?اونيكس|(?:اونيكس )?(?:owners?|team|management)|(?:مين|من) (?:اسسك|عملك|صممك|صنعك))$/,
    source: "messages / footer.founders",
    answer: {
      ar: "مؤسّسا أونيكس هنّن MZ وتاله جركس. ما عندي تفاصيل مؤكّدة عن توزيع المسؤوليات.",
      en: "MZ and Tala Jarkas co-founded ONYX. I don’t have confirmed details about their current roles.",
    },
  },
  {
    id: "location",
    aliases:
      /^(?:وين (?:مكانكم|موجودين|مقر اونيكس|موقعكم)|اين (?:تقع|مقر) اونيكس|where (?:is اونيكس|are you) (?:based|located))$/,
    source: "messages / footer.location",
    answer: { ar: "أونيكس بدمشق، سوريا.", en: "ONYX is based in Damascus, Syria." },
  },
  {
    id: "brand",
    aliases:
      /^(?:شو (?:هو )?|ما (?:هو |هي )?|عرفني (?:علي |ع )?|what (?:is|s) |tell me about )اونيكس$/,
    source: "messages / landing",
    answer: {
      ar: "أونيكس علامة ستريت وير بتجمع بين اللبس والتعبير الشخصي، وبالاستوديو فينا نصمّم هودي برسمة أو عبارة من اختيارنا.",
      en: "ONYX brings personal expression to streetwear. In Studio you can design a hoodie with your own artwork or lettering.",
    },
  },
  {
    id: "founders",
    aliases:
      /^(?:مين (?:اسس|موسس|موسسين|اصحاب)|من (?:اسس|موسس)|who (?:founded|started|created)|who are the founders of) (?:شركه |براند )?اونيكس$|^اونيكس founders$/,
    source: "messages / footer.founders",
    answer: {
      ar: "مؤسّسا أونيكس هنّن MZ وتاله جركس.",
      en: "The ONYX founders are MZ and Tala Jarkas.",
    },
  },
  {
    id: "products",
    aliases:
      /^(?:شو (?:عندكن|عندكم|المنتجات|فيني صمم)|what (?:products|can i design)|supported products|available services|شو الخدمات)/,
    source: "studio catalog / garment",
    tool: "artwork",
    answer: {
      ar: "بالاستوديو فينا نخصّص الهودي من الأمام والظهر، ونضيف صور ونصوص وأشكال. التوفّر منرجع فيه للمعلومات المعروضة بالموقع.",
      en: "Studio supports front and back hoodie designs with images, lettering and shapes. Check the site for current availability.",
    },
  },
  {
    id: "tools",
    aliases: /^(?:شو (?:بتعمل|فينا نعمل|الادوات)|what (?:can you do|tools))/,
    source: "Studio / library",
    tool: "text",
    answer: {
      ar: "فينا نضيف صورة أو نص أو شكل، نضبط الألوان ونشيل الخلفية. فيني كمان دلّك على الأداة بمكانها.",
      en: "We can add images, text or shapes, adjust colors and remove backgrounds. I can point to the controls.",
    },
  },
  {
    id: "colors",
    aliases: /^(?:شو (?:هي )?(?:ال)?الوان|what colou?rs|available colou?rs)/,
    source: "editor / garment-parts",
    tool: "color",
    answer: {
      ar: "ألوان المعاينة للهودي أسود وأبيض وأزرق. لون الرسمة مستقلّ.",
      en: "Hoodie previews come in black, white and blue. Artwork colors are separate.",
    },
  },
  {
    id: "uploads",
    aliases:
      /(?:صيغ|انواع الصور|حجم (?:ملف|الصوره المسموح)|upload limit|file (?:type|format)|supported (?:format|image))/,
    source: "uploads / validation",
    tool: "upload",
    answer: {
      ar: "منقدر نرفع PNG أو JPEG أو WebP ثابتة، لحدّ 12 ميبيبايت و12 ميغابكسل و8192 بكسل لكل ضلع.",
      en: "Static PNG, JPEG or WebP up to 12 MiB, 12 MP and 8,192 px per side.",
    },
  },
  {
    id: "storage",
    aliases: /بينحفظ|وين محفوظ|where (?:is|are|do).*saved (?:locally|on)|how does saving work/,
    source: "projects / project-repository",
    tool: "saved",
    answer: {
      ar: "التصاميم المحفوظة بتضلّ بهالمتصفح. للنقل لجهاز تاني منصدّر ملف ‎.ox من المحفوظات.",
      en: "Saved designs stay in this browser. Export an .ox file from Saved to move one to another device.",
    },
  },
  {
    id: "ordering",
    aliases:
      /كيف (?:فيني |بدي )?(?:اطلب|اشتري)|طريقه الطلب|how (?:can|do) i (?:buy|order)|checkout/,
    source: "landing / how it works, workflow-bar / Review & Size",
    answer: {
      ar: "بعد التصميم منفتح «المراجعة والمقاس»، منختار المقاس والعدد ومنحفظ المراجعة. الموقع بيذكر واتساب للطلب لاحقًا. الحفظ ما بيبعت طلب وما في دفع من الاستوديو حاليًا.",
      en: "Open Review & Size, check both sides, choose size and quantity, then save the review. The site describes a future WhatsApp ordering step. Saving does not submit an order. Studio has no live checkout.",
    },
  },
  {
    id: "ideas",
    aliases: /ستايل|streetwear|تنسيق اللبس/,
    source: "landing / story, Studio / catalog",
    answer: {
      ar: "فكرة للستريت وير: تاج صغير عالصدر مع عبارة عريضة عالظهر، أو تنّين بلون متباين على هودي سادة.",
      en: "Try a small chest crown with bold back lettering, or a contrasting dragon on a plain hoodie.",
    },
  },
  {
    id: "sizing",
    aliases: /كيف (?:بعرف|بختار) مقاسي|which size|size chart|size guide/,
    source: "Studio / Review & Size",
    tool: "review",
    answer: {
      ar: "من «المراجعة والمقاس» فينا نقارن القياسات قبل اختيار المقاس.",
      en: "Compare the measurements in Review & Size before choosing a size.",
    },
  },
] as const satisfies readonly Topic[];
export function answerFact(q: string, lang: Language) {
  const question = q
    .replace(/^(?:طيب |يا اونيكس |لو سمحت |please )/, "")
    .replace(/(?: لو سمحت| please)$/, "");
  return knowledge.find((topic) => topic.aliases.test(question))?.answer[lang];
}
