import type { GarmentPart, HoodieColor } from "../editor/garment-parts";

type PartCopy = {
  show: string;
  entire: string;
  pick: string;
  choose: string;
  cancel: string;
  close: string;
  apply: string;
  continuePart: string;
  continuationHint: string;
  localOnly: string;
  destination: string;
  recover: string;
  original: string;
  previewColors: string;
  colors: Record<HoodieColor, string>;
  parts: Record<GarmentPart, string>;
};
export const garmentPartCopy: Record<"en" | "ar", PartCopy> = {
  en: {
    show: "Print area",
    entire: "Entire hoodie",
    pick: "Pick on hoodie",
    choose: "Choose a part",
    cancel: "Cancel",
    close: "Close part picker",
    apply: "Apply",
    continuePart: "Continue on the same part on the other side",
    continuationHint:
      "Artwork crossing a registered edge appears on the matching fabric of the other side.",
    localOnly: "This part belongs to the front only.",
    destination: "Choose a destination for front-only parts",
    recover: "Move into selected area",
    original: "Original cut",
    previewColors: "Colors shown are for preview.",
    colors: { black: "Black", white: "White", blue: "Blue" },
    parts: {
      "torso-full": "Torso",
      hood: "Hood",
      torso: "Torso",
      waistband: "Waistband",
      pocket: "Pocket",
      "sleeve-wearer-right": "Right sleeve",
      "sleeve-wearer-left": "Left sleeve",
      "cuff-wearer-right": "Right cuff",
      "cuff-wearer-left": "Left cuff",
      "hood-wearer-right": "Right hood panel",
      "hood-wearer-left": "Left hood panel",
      "hood-lining": "Hood lining",
      "hood-crown": "Hood crown",
    },
  },
  ar: {
    show: "منطقة الطباعة",
    entire: "الهودي بالكامل",
    pick: "اختيار على الهودي",
    choose: "اختر قطعة",
    cancel: "إلغاء",
    close: "إغلاق نافذة اختيار القطعة",
    apply: "تطبيق",
    continuePart: "متابعة على نفس الجزء في الوجه الآخر",
    continuationHint: "عند عبور حافة مسجّلة، يظهر امتداد الرسم على القطعة المقابلة في الوجه الآخر.",
    localOnly: "توجد هذه القطعة في الوجه الأمامي فقط.",
    destination: "اختر وجهة للقطع الموجودة في الأمام فقط",
    recover: "نقل إلى المنطقة المحددة",
    original: "القصّة الأصلية",
    previewColors: "الألوان المعروضة للمعاينة.",
    colors: { black: "أسود", white: "أبيض", blue: "أزرق" },
    parts: {
      "torso-full": "الجذع",
      hood: "القلنسوة",
      torso: "الجذع",
      waistband: "حزام الخصر",
      pocket: "الجيب",
      "sleeve-wearer-right": "الكم الأيمن",
      "sleeve-wearer-left": "الكم الأيسر",
      "cuff-wearer-right": "إسورة الكم الأيمن",
      "cuff-wearer-left": "إسورة الكم الأيسر",
      "hood-wearer-right": "الجانب الأيمن للقلنسوة",
      "hood-wearer-left": "الجانب الأيسر للقلنسوة",
      "hood-lining": "بطانة القلنسوة",
      "hood-crown": "تاج القلنسوة",
    },
  },
};
