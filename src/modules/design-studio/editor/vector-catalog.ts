import { studioEditions } from "./sticker-editions";
type Label = { readonly en: string; readonly ar: string };
const label = (en: string, ar: string): Label => ({ en, ar });

export type StickerCategory = "energy" | "symbols" | "labels" | "pressworks" | "optics";
export type StickerMode = "single" | "regions" | "fixed";
export interface StickerDefinition {
  readonly id: string;
  readonly category: StickerCategory;
  readonly name: Label;
  readonly mode: StickerMode;
  readonly palette: readonly string[];
  readonly colorLabels: readonly Label[];
  readonly viewBox: readonly [number, number, number, number];
  readonly paths: readonly { readonly d: string; readonly color: number }[];
}
/** Original ONYX collection. Each immutable revision includes its authored geometry and palettes. */
export const stickerRevision = "onyx-stickers-1";
export const stickerProvenance = {
  origin: "Original path geometry authored for the ONYX Studio project",
  rights: "LicenseRef-ONYX-Original",
  externalAssets: false,
} as const;
const ink = label("Ink", "الحبر");
const accent = label("Accent", "اللون الإضافي");
const core = label("Core", "القلب");
const white = "#f1f4eb";
const orange = "#ff6947";
const yellow = "#f5d25d";
const blue = "#91d4e5";
const black = "#172532";

export const stickerCatalog: readonly StickerDefinition[] = [
  ...studioEditions,
  {
    id: "split-bolt",
    category: "energy",
    name: label("Split voltage", "البرق المشطور"),
    mode: "single",
    palette: [yellow],
    colorLabels: [ink],
    viewBox: [0, 0, 96, 112],
    paths: [
      {
        color: 0,
        d: "M52 2 13 62 41 58 24 109 82 40 52 45 78 2Z M18 29 4 51 22 44 33 25Z M75 70 57 92 76 85 91 64Z",
      },
    ],
  },
  {
    id: "afterburn",
    category: "energy",
    name: label("Afterburn", "لهب متوهج"),
    mode: "regions",
    palette: [orange, yellow],
    colorLabels: [ink, core],
    viewBox: [0, 0, 96, 112],
    paths: [
      {
        color: 0,
        d: "M45 2C53 22 76 24 69 51 79 48 82 40 82 34 102 62 91 101 59 108 32 117 4 97 5 72 5 55 16 44 22 28 21 45 28 50 32 51 43 40 51 21 45 2Z",
      },
      {
        color: 1,
        d: "M51 53C49 66 65 69 61 84 68 82 71 77 72 73 78 89 64 102 50 102 34 101 23 91 24 78 28 83 30 84 34 84 35 72 48 64 51 53Z",
      },
    ],
  },
  {
    id: "solar-flare",
    category: "energy",
    name: label("Solar flare", "وهج شمسي"),
    mode: "regions",
    palette: [yellow, orange, white],
    colorLabels: [ink, accent, core],
    viewBox: [0, 0, 110, 106],
    paths: [
      {
        color: 0,
        d: "M57 1 63 24 82 10 78 33 103 30 87 48 108 60 83 65 91 88 69 78 64 105 51 84 33 101 34 76 10 81 24 61 2 51 27 44 19 21 42 31Z",
      },
      {
        color: 1,
        d: "M53 29C69 27 81 39 82 54 82 69 69 79 55 79 39 78 29 66 31 52 32 40 40 32 53 29Z",
      },
      { color: 2, d: "M56 38 61 49 72 53 61 58 55 70 50 59 39 55 50 49Z" },
    ],
  },
  {
    id: "comet-tail",
    category: "energy",
    name: label("Comet trail", "أثر المذنّب"),
    mode: "single",
    palette: [white],
    colorLabels: [ink],
    viewBox: [0, 0, 128, 83],
    paths: [
      {
        color: 0,
        d: "M101 4 106 22 125 30 108 37 101 55 94 39 76 33 92 24Z M82 12C57 24 30 43 6 66 18 46 44 24 82 12Z M78 29C52 42 34 58 16 82 22 61 43 40 78 29Z M79 44C65 55 57 66 51 80 50 66 64 52 79 44Z",
      },
    ],
  },
  {
    id: "orbit-eye",
    category: "symbols",
    name: label("Orbit eye", "عين المدار"),
    mode: "regions",
    palette: [blue, black, white],
    colorLabels: [ink, core, accent],
    viewBox: [0, 0, 136, 88],
    paths: [
      {
        color: 0,
        d: "M3 49C26 15 53 13 74 16 99 18 119 30 132 43 109 66 83 75 61 73 36 71 15 62 3 49Z M15 7 29 12 23 16Z M104 75 114 78 129 69 121 81 108 85Z",
      },
      { color: 1, d: "M42 48A25 25 0 1 0 92 45A25 25 0 1 0 42 48Z" },
      { color: 2, d: "M66 25 71 39 84 43 71 49 67 63 62 49 49 46 61 39Z" },
    ],
  },
  {
    id: "broken-heart",
    category: "symbols",
    name: label("Fault line", "قلب متصدّع"),
    mode: "fixed",
    palette: ["#f488a1", "#c75176", white],
    colorLabels: [],
    viewBox: [0, 0, 106, 98],
    paths: [
      { color: 0, d: "M50 94C36 82 8 64 3 40-3 13 27-3 50 19L57 9 48 38 61 45 44 65 55 70Z" },
      { color: 1, d: "M58 91 64 68 53 63 71 44 59 36 67 12C86 0 108 16 103 39 99 58 79 78 58 91Z" },
      { color: 2, d: "M12 35C12 24 20 16 31 17L28 21C21 21 17 27 16 34Z" },
    ],
  },
  {
    id: "wayfinder",
    category: "symbols",
    name: label("Wayfinder", "بوصلة الطريق"),
    mode: "single",
    palette: [white],
    colorLabels: [ink],
    viewBox: [0, 0, 108, 108],
    paths: [
      {
        color: 0,
        d: "M91 7 64 65 15 98 44 43Z M77 23 49 47 61 58Z M7 52 33 48 28 54Z M53 5 57 28 51 33Z M76 80 89 91 81 76Z M97 47 80 54 78 50Z",
      },
    ],
  },
  {
    id: "signal-wave",
    category: "symbols",
    name: label("Frequency", "موجة التردد"),
    mode: "single",
    palette: [blue],
    colorLabels: [ink],
    viewBox: [0, 0, 130, 76],
    paths: [
      {
        color: 0,
        d: "M2 40H19L33 19 44 49 58 3 73 58 85 25 95 43 105 33H128V40H109L94 55 86 42 72 73 59 29 45 67 31 34 23 47H2Z M7 24H18L15 30H7Z M111 50H122V55H107Z",
      },
    ],
  },
  {
    id: "night-shift",
    category: "labels",
    name: label("Night shift", "المناوبة الليلية"),
    mode: "fixed",
    palette: [blue, black, yellow],
    colorLabels: [],
    viewBox: [0, 0, 146, 70],
    paths: [
      { color: 0, d: "M16 3H139L143 12 131 60 121 67H6L2 59 12 10Z" },
      { color: 1, d: "M20 10H134L122 59H10Z" },
      {
        color: 2,
        d: "M45 16C31 18 26 38 39 47 46 52 55 51 62 45 59 55 44 60 33 52 17 40 24 17 45 16Z M72 18H119L116 24H69Z M69 31H110L107 37H65Z M63 44H95L92 50H60Z M54 18 56 22 61 23 57 26 56 31 53 27 48 26 52 23Z",
      },
    ],
  },
  {
    id: "transit-tag",
    category: "labels",
    name: label("Transit tag", "بطاقة العبور"),
    mode: "regions",
    palette: [orange, black],
    colorLabels: [ink, accent],
    viewBox: [0, 0, 146, 75],
    paths: [
      { color: 0, d: "M4 29 27 5H140V69H27L4 48Z M19 38A5 5 0 1 0 29 38A5 5 0 1 0 19 38Z" },
      {
        color: 1,
        d: "M45 18H55V56H45Z M60 18H64V56H60Z M69 18H78V56H69Z M83 18H87V56H83Z M92 18H96V56H92Z M101 18H115V56H101Z M120 18H125V56H120Z",
      },
    ],
  },
  {
    id: "latitude-seal",
    category: "labels",
    name: label("Latitude seal", "ختم المدار"),
    mode: "fixed",
    palette: ["#b8b59a", black, white],
    colorLabels: [],
    viewBox: [0, 0, 108, 108],
    paths: [
      { color: 0, d: "M54 2 88 13 104 41 101 73 77 98 45 105 16 89 3 59 11 28 31 8Z" },
      { color: 1, d: "M54 12A42 42 0 1 0 54 96A42 42 0 1 0 54 12Z" },
      {
        color: 2,
        d: "M24 52C31 32 51 20 75 24 68 26 60 30 53 34 66 33 78 35 85 40L82 45C65 37 49 37 37 45L31 51 78 48 76 54 28 58Z M25 65 78 59 75 65 29 71Z M35 77 68 71C59 81 45 83 35 77Z",
      },
    ],
  },
  {
    id: "check-band",
    category: "labels",
    name: label("Finish strip", "شريط النهاية"),
    mode: "single",
    palette: [white],
    colorLabels: [ink],
    viewBox: [0, 0, 144, 62],
    paths: [
      {
        color: 0,
        d: "M14 6H141L138 11H11Z M8 52H134L131 57H5Z M19 17H38L34 30H15Z M34 30H53L49 44H30Z M57 17H76L72 30H53Z M72 30H91L87 44H68Z M95 17H114L110 30H91Z M110 30H129L125 44H106Z",
      },
    ],
  },
];
const stickersById = new Map(stickerCatalog.map((sticker) => [sticker.id, sticker]));
export function stickerDefinition(id: string) {
  const sticker = stickersById.get(id);
  if (!sticker) throw new Error("Unknown ONYX sticker");
  return sticker;
}
export const shapeCatalog = [
  { type: "rectangle", name: label("Rectangle", "مستطيل"), size: [250, 150] },
  {
    type: "rounded-rectangle",
    name: label("Rounded rectangle", "مستطيل مستدير"),
    size: [250, 150],
  },
  { type: "square", name: label("Square", "مربّع"), size: [176, 176] },
  { type: "circle", name: label("Circle", "دائرة"), size: [190, 190] },
  { type: "ellipse", name: label("Ellipse", "شكل بيضاوي"), size: [252, 154] },
  { type: "triangle", name: label("Triangle", "مثلّث"), size: [208, 180] },
  { type: "diamond", name: label("Diamond", "مُعيّن"), size: [180, 220] },
  { type: "pentagon", name: label("Pentagon", "خماسي"), size: [194, 188] },
  { type: "hexagon", name: label("Hexagon", "سداسي"), size: [212, 184] },
  { type: "polygon", name: label("Polygon", "مضلّع"), size: [196, 196] },
  { type: "star", name: label("Star", "نجمة"), size: [206, 200] },
  { type: "heart", name: label("Heart", "قلب"), size: [210, 192] },
  { type: "line", name: label("Line", "خط"), size: [244, 36] },
  { type: "arrow", name: label("Arrow", "سهم"), size: [254, 126] },
  { type: "ring", name: label("Ring", "حلقة"), size: [190, 190] },
] as const;
export type ShapeType = (typeof shapeCatalog)[number]["type"];
export function vectorName(
  object:
    | { kind: "shape"; geometry: { type: ShapeType }; name: string }
    | { kind: "sticker"; sticker: { id: string }; name: string },
  locale: "ar" | "en",
) {
  const names =
    object.kind === "shape"
      ? shapeCatalog.find((s) => s.type === object.geometry.type)!.name
      : stickerDefinition(object.sticker.id).name;
  return object.name === names.en || object.name === names.ar ? names[locale] : object.name;
}
