import type { EditorController } from "../editor/controller";
import { textLimits } from "../editor/text-model";
import { isHood } from "../editor/hood-view";
import { normal } from "./policy";
import type { Decision, Destination } from "./dialog";

export const siteGuides = {
  garmentOutline: [
    "بدّل حدود القطعة لتمييز الحواف. ما بتنطبع على التصميم.",
    "Toggle the garment outline for contrast. It isn’t printed.",
  ],
  redoEdit: ["أعد آخر خطوة تراجعت عنها.", "Redo the last action you undid."],
  cameraHand: [
    "فعّل اليد واسحب لتحريك المعاينة بدون تحريك الطبقات.",
    "Use the hand tool and drag to pan without moving a layer.",
  ],
  light: ["اختَر «فاتح» لتغيير مظهر الموقع.", "Choose Light to change the site theme."],
  dark: ["اختَر «داكن» لتغيير مظهر الموقع.", "Choose Dark for the site theme."],
  appearance: ["اختَر المظهر من قائمة الألوان.", "Choose a theme from Appearance."],
  language: ["اختَر لغة الواجهة من هنا.", "Choose your interface language here."],
  arrange: [
    "اسحب مقبض اللوحة إلى مكانها الجديد ثم أكّد الترتيب.",
    "Drag a panel grip to its new spot, then confirm the layout.",
  ],
  compactPanels: [
    "ترتيب اللوحات للشاشات الواسعة. هون بتفتح اللوحات من الشريط العلوي.",
    "Rearranging panels needs a wide screen. Here, use the panel tabs.",
  ],
  purchase: [
    "تابع، اختَر المقاس والكمية ثم اعرض الملخّص. الطلب والدفع غير متاحين حاليًا.",
    "Continue, choose size and quantity, then view the summary. Ordering and payment are unavailable.",
  ],
  sizeGuide: [
    "تابع ثم افتح دليل المقاسات للمقارنة.",
    "Continue, then open the size guide to compare measurements.",
  ],
  multiSize: [
    "اختَر مقاسًا ثم «إضافة مقاس آخر». اختيار مقاس مباشرةً يستبدل الحالي.",
    "Choose a size, then Add another size. Tapping another size directly replaces the current one.",
  ],
  pencil: [
    "اضغط القلم لفتح تعديل المحدّد.",
    "Press the pencil to open the selected layer’s properties.",
  ],
  outlineText: [
    "افتح تعديل وفعّل «بدون تعبئة». بيضل لون الحدود وسماكتها قابلين للتعديل.",
    "Open Edit and enable No fill. You can still adjust stroke width and color.",
  ],
  stretchText: [
    "من تعديل اختَر التمديد. افصل المحورين لتغيير العرض أو الارتفاع وحده حتى 1000٪.",
    "In Edit choose Stretch. Unlink the axes to change width or height alone, up to 1000%.",
  ],
  mask: [
    "من قصّ الصورة اختَر القناع لإظهار جزء من الصورة داخل شكل، دون حذف الأصل.",
    "In Crop choose Mask to show the image inside a shape without deleting the original.",
  ],
  hoodGuide: [
    "من موضع التصميم اختَر الطاقية، أو أخفِها للعمل على قماش الظهر تحتها.",
    "Choose Hood in placement to design it, or hide it to work on the back underneath.",
  ],
  transfer: [
    "اضغط «نقل إلى» لتغيير السطح، أو اسحب المقبض بين المجموعتين.",
    "Use Move to or drag the grip between groups to change surfaces.",
  ],
  stack: [
    "اسحب المقبض حتى يظهر الخط بالمكان المطلوب. أعلى القائمة يظهر في المقدّمة ضمن السطح.",
    "Drag the grip to the insertion line. Higher rows paint in front on the same surface.",
  ],
  fit: ["اضغط لعرض القطعة كاملة ضمن المساحة.", "Fit the entire garment in the workspace here."],
  viewSide: [
    "من «العرض» اختر الأمام أو الخلف أو الجهتين أو 3D. اسحب بالزر الأيمن للتدوير وبالأيسر لتحريك القطعة أو الرسم المحدد. على الهاتف دوّر بإصبع وحرّك بإصبعين. اختيار الرسم يوقف المشي أو التموّج مؤقتًا.",
    "In View, choose Front, Back, Both or 3D. Right drag to orbit, left drag to pan or move the selected design. On touch, orbit with one finger and pan with two. Selecting artwork pauses Walk or Wave.",
  ],
  saveDesign: ["احفظ نسخة على هذا الجهاز من هنا.", "Save a copy on this device here."],
} as const;

export const reviewGuides = new Set<Destination>(["purchase", "multiSize", "sizeGuide"]);
export const propertyGuides = new Set<Destination>([
  "pencil",
  "outlineText",
  "stretchText",
  "mask",
  "crop",
  "pixels",
  "halftone",
  "replace",
  "background",
  "placement",
]);
export type DirectEdit = {
  kind: "direct";
  id: string;
  change: "outline" | "stretch" | "transfer";
  scale?: number;
  axis?: "scaleX" | "scaleY";
  hood?: boolean;
};
export function siteHelp(
  input: string,
  controller: EditorController,
  ar: boolean,
): Decision | DirectEdit | undefined {
  const q = normal(input);
  const guide = (target: Destination): Decision => ({ kind: "guide", target });
  const say = (a: string, b: string): Decision => ({ kind: "say", reply: ar ? a : b });
  const { activeSide: side, selection, project } = controller.getSnapshot();
  const id = selection[side].length === 1 ? selection[side][0] : undefined;
  const item = id ? project.sides[side].objectsById[id] : undefined;
  const command =
    !/[?؟]/.test(input) &&
    !/(?:^| )(?:كيف|وين|شلون|ازاي|اشرح|شو|هل|فين|علمني|لا|ما بدي|how|where|why|explain|what|can i|don t|not|should|show me)(?: |$)/.test(
      q,
    );
  if (
    /حدود (?:الهودي|القطعه)|تحديد حواف|garment outline|hoodie outline|outline of the hoodie/.test(q)
  )
    return guide("garmentOutline");
  if (!command && /redo|اعيد الخطوه|اعاده التعديل/.test(q)) return guide("redoEdit");
  if (/تحريك المعاينه|حرك اللوحه|اداه اليد|اسحب المعاينه|\bpan\b|hand tool/.test(q))
    return guide("cameraHand");
  if (
    /الوضع الفاتح|الوضع فاتح|الوضع الابيض|المود الفاتح|للوضع الفاتح|خلفيه فاتحه|مظهر فاتح|المظهر الفاتح|ثيم فاتح|الوضع النهاري|مود فاتح|لايت مود|\blight (?:mode|theme)|\b(?:switch|set|go|to) (?:to )?light\b/.test(
      q,
    )
  )
    return guide("light");
  if (
    /الوضع الداكن|الوضع الليلي|ثيم غامق|المظهر الداكن|دارك مود|\bdark (?:mode|theme)|\b(?:switch|set|go|to) (?:to )?dark\b/.test(
      q,
    )
  )
    return guide("dark");
  if (/مظهر الموقع|الثيم|السمه|مظهر الواجهه|appearance|theme/.test(q)) return guide("appearance");
  if (
    /لغه (?:الموقع|البرنامج|الواجهه|التطبيق)|الموقع (?:ل?عربي|ل?انجليزي)|غير اللغه|بدل اللغه|تغيير اللغه|لغه العرض|language menu|\b(?:site|app|interface|switch|change|website|display)\b.*\b(?:language|arabic|english)\b|\blanguage (?:setting|menu|switch)/.test(
      q,
    )
  )
    return guide("language");
  if (
    /ترتيب اللوحات|ارتب البانلات|اماكن القوائم|رتب اللوحات|ترتيب الواجهه|مكان اللوح|اماكن اللوح|نقل اللوح|مساحه العمل|ترتيب القوائم|\b(?:arrange|rearrange|layout|dock|move|swap|reorder)\b.*\b(?:panels?|workspace|sidebar|tools|library)\b|workspace layout|panel arrangement/.test(
      q,
    )
  )
    return guide("arrange");
  if (/دليل (?:ال)?مقاس|جدول (?:ال)?مقاس|size (?:guide|chart)|measurements/.test(q))
    return guide("sizeGuide");
  if (
    /مقاس (?:اخر|تاني|ثاني)|اكتر من مقاس|عده مقاسات|مقاسين|(?:multiple|several|another|two|different) sizes?/.test(
      q,
    )
  )
    return guide("multiSize");
  if (
    /للشراء|اشتري|بشتري|اطلب|للطلب|اكمل الطلب|بكمل(?: الشراء| الطلب| للشراء| طلبي|$)|ملخص الطلب|اختار المقاس|تغيير الكميه|الدفع|(?:^| )(?:checkout|check out|buy|purchase|order summary|place (?:my |an |the )?order|order (?:a|this|my|it)|how (?:can|do) i order|pay|choose (?:my |a )?size|quantity)(?: |$)/.test(
      q,
    )
  )
    return guide("purchase");
  if (
    /بدون تعبئه|بلا تعبئه|حدود (?:فقط|بس)|نص مفرغ|نص مجوف|تعبئه شفافه|بدون حشوه|(?:no|transparent|remove) fill|outline only|outline (?:my |the )?text|hollow (?:type|letters|text)|text outline/.test(
      q,
    ) ||
    /تمديد|تمطيط|تمدد|مدد|مط النص|استطاله|stretch|تمط|مطي/.test(q)
  ) {
    if (!id || item?.kind !== "text" || item.locked || !item.visible)
      return say(
        "أي نص بدك تعدّل؟ حدّد طبقة نص واحدة مفتوحة القفل.",
        "Which text should I change? Select one unlocked text layer.",
      );
    const stretch = /تمديد|تمطيط|تمدد|مدد|مط النص|استطاله|stretch|تمط|مطي/.test(q);
    if (
      !command ||
      (stretch &&
        !/^(?:please |لو سمحت |ممكن |فيك |بدي |can you |could you )*(?:stretch|set|change|make|مدد|مط|خلي|طبق|زيد)/.test(
          q,
        ))
    )
      return guide(stretch ? "stretchText" : "outlineText");
    if (!stretch)
      return /^(?:please |لو سمحت |ممكن )?(?:make|set|remove|apply|outline|خلي|حط|طبق|شيل|فرغ)/.test(
        q,
      )
        ? { kind: "direct", id, change: "outline" }
        : guide("outlineText");
    const numbers = input
      .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
      .match(/-?\d+(?:[.,]\d+)?/g);
    if (!numbers) return guide("stretchText");
    const scale = Number(numbers[0]?.replace(",", "."));
    const { min, max } = textLimits.scale;
    if (numbers.length !== 1 || !Number.isFinite(scale) || scale < min || scale > max)
      return say("حدّد نسبة واحدة بين 10٪ و1000٪.", "Choose one value from 10% to 1000%.");
    return {
      kind: "direct",
      id,
      change: "stretch",
      scale,
      axis: /عمود|راسي|طول|ارتفاع|vertical|height/.test(q)
        ? "scaleY"
        : /افقي|عرض|horizontal|width/.test(q)
          ? "scaleX"
          : undefined,
    };
  }
  if (/قناع|ماسك|mask\b/.test(q)) return guide("mask");
  if (/هالف تون|هاف تون|نصفي|طباعه نقطيه|hal[fp][ -]?tone|نقط الطباعة/.test(q))
    return guide("halftone");
  if (/قص الصوره|بقص|اقص|crop\b/.test(q)) return guide("crop");
  if (
    /عدل (?:ال)?صور|تعديل (?:ال)?صور|تاثيرات الصور|edit (?:my |the |an )?(?:image|picture|photo)|image (?:edit|effects|adjust)/.test(
      q,
    )
  )
    return guide("pixels");
  if (
    /خصائص (?:العنصر|الطبقه)|(?:قلم|زر) التعديل|تعديل (?:العنصر|الطبقه)|element properties|layer properties|edit (?:button|pencil)/.test(
      q,
    )
  )
    return item
      ? guide("pencil")
      : say(
          "أي عنصر بدك تعدّل؟ حدّده من الطبقات.",
          "Which element should I edit? Select it in Layers.",
        );
  if (
    !/البس|شيل الطاقيه|طاقيتك|your hood|hood up|hood down/.test(q) &&
    /طاقيه|قبعه|طربوش|\bhood\b|بين السطح|بين المجموع|للباقي|to (?:the )?rest/.test(q)
  ) {
    const moving = /انقل|نقل|حرك|بنقل|move|transfer|between/.test(q);
    if (!moving || side !== "back") return guide("hoodGuide");
    if (!id || !item?.visible || item.locked)
      return say(
        "أي طبقة بدك تنقل؟ حدّد طبقة واحدة مفتوحة القفل.",
        "Which layer should move? Select one unlocked layer.",
      );
    const hood = /الي (?:ال)?طاقيه|للطاقيه|عالطاقيه|(?:to|onto) (?:the )?hood\b/.test(q);
    const rest = /للباقي|للظهر|الي الباقي|(?:to|onto) (?:the )?(?:rest|back|body)/.test(q);
    if (command && hood !== rest && isHood(item.garmentPart) === hood)
      return say("الطبقة موجودة أصلًا على هالسطح.", "The layer already belongs to that surface.");
    if (command && hood !== rest && isHood(item.garmentPart) !== hood)
      return { kind: "direct", id, change: "transfer", hood };
    return guide("transfer");
  }
  if (
    /ترتيب الطبق|رتب الطبق|ترتيب العناصر|فوق طبقه|reorder layers|layer order|stacking|rearrange layers/.test(
      q,
    )
  )
    return item ? guide("stack") : guide("layers");
  if (/ملاءمه|كامل القطعه|fit (?:to |the )?(?:screen|garment|view)/.test(q)) return guide("fit");
  if (
    /(?:^| )(?:[23] ?d|three dimensional|walk cycle|hanger pose|t pose|ثلاثي الابعاد|وضعيه المشي|وضعيه الهودي)(?: |$)/.test(
      q,
    )
  )
    return guide("viewSide");
  if (/كيف.*(?:الجهه|الخلف|الوجهين)|switch sides|show both sides|see the back/.test(q))
    return guide("viewSide");
  if (/كيف.*(?:احفظ|بحفظ)|how.*save/.test(q)) return guide("saveDesign");
}
