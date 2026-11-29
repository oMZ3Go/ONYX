import type { StickerDefinition } from "./vector-catalog";

const paper = "#e8e5d9",
  graphite = "#273540",
  steel = "#9bbdcb",
  vermilion = "#e56c4c";
const ink = { en: "Ink", ar: "الحبر" },
  mark = { en: "Registration mark", ar: "علامة المحاذاة" };
const plate = { en: "Plate", ar: "اللوح" };

// Each contour is a closed band. The spacing and eccentricity give the print
// an optical fold, including at thumbnail size, without embedded raster data.
const pleats = Array.from({ length: 9 }, (_, i) => {
  const y = 14 + i * 9;
  return `M6 ${y + 18}C37 ${y + 16} 42 ${y - 12} 66 ${y - 10}S92 ${y + 10} 120 ${y - 7}L120 ${y - 3}C93 ${y + 15} 81 ${y - 4} 66 ${y - 5}S38 ${y + 22} 6 ${y + 23}Z`;
}).join(" ");
const ring = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const notches = Array.from(
  { length: 9 },
  (_, i) => `M${34 + i * 7} 78h3v${i % 3 === 0 ? 9 : 5}h-3Z`,
).join(" ");
// Dedicated editions are additive; original sticker IDs, paths and palettes remain stable.
export const studioEditions: readonly StickerDefinition[] = [
  {
    id: "fold-register",
    category: "optics",
    name: { en: "Fold register", ar: "طيات التسجيل" },
    mode: "regions",
    palette: [paper, vermilion],
    colorLabels: [ink, mark],
    viewBox: [0, 0, 128, 114],
    paths: [
      { color: 0, d: pleats },
      { color: 1, d: "M5 9h9v2H7v7H5Z M113 99h9v9h-2v-7h-7Z M5 107h28v2H5Z M37 107h3v2h-3Z" },
    ],
  },
  {
    id: "pressure-index",
    category: "pressworks",
    name: { en: "Pressure index", ar: "مؤشر الضغط" },
    mode: "regions",
    palette: [steel, vermilion],
    colorLabels: [plate, mark],
    viewBox: [0, 0, 134, 96],
    paths: [
      {
        color: 0,
        d:
          "M7 68C9 35 30 12 59 9c32-4 60 15 68 44l-8 3C111 29 88 14 61 17 36 20 18 40 16 68Z M23 67c2-22 19-41 39-43v5C44 32 31 47 29 67Z M15 74h9v14h-9Z M112 71h8v17h-8Z M27 91h82v2H27Z " +
          notches,
      },
      { color: 1, d: "M59 65 101 32 70 69Z " + ring(62, 67, 6) + " " + ring(62, 67, 2) },
    ],
  },
  {
    id: "twill-cut",
    category: "pressworks",
    name: { en: "Bias cut", ar: "قصّة مائلة" },
    mode: "single",
    palette: [paper],
    colorLabels: [ink],
    viewBox: [0, 0, 132, 96],
    paths: [
      {
        color: 0,
        d: "M8 71 57 14h15L23 71Z M31 71 80 14h15L46 71Z M54 71 103 14h15L69 71Z M80 68l31-36 12 7-26 29Z M8 78h90v3H8Z M8 86h52v2H8Z M104 74l10-11h9l-10 11Z M105 83h18v4h-18Z",
      },
    ],
  },
  {
    id: "phase-lens",
    category: "optics",
    name: { en: "Phase lens", ar: "عدسة الطور" },
    mode: "regions",
    palette: [steel, paper],
    colorLabels: [plate, ink],
    viewBox: [0, 0, 132, 108],
    paths: [
      {
        color: 0,
        d: "M5 57C22 23 55 4 89 8c18 2 32 12 38 26-6 29-36 54-69 63-24 6-44-4-53-21Z M13 58c10 14 28 19 48 12 27-9 45-24 54-39-11-12-28-14-46-10-24 5-45 18-56 37Z",
      },
      {
        color: 1,
        d: "M21 56c23-27 59-41 87-30-28-4-56 8-77 29l-4 6Z M32 65c13 1 34-4 55-17-14 15-31 24-47 24Z M49 90c20 0 52-17 68-36-11 23-39 42-64 45Z",
      },
    ],
  },
  {
    id: "inspection-tab",
    category: "pressworks",
    name: { en: "Inspection tab", ar: "بطاقة الفحص" },
    mode: "fixed",
    palette: [paper, graphite, vermilion],
    colorLabels: [],
    viewBox: [0, 0, 148, 78],
    paths: [
      { color: 0, d: "M5 6h135l4 5v46l-15 15H5Z M115 16h17v6h-17Z" },
      {
        color: 1,
        d: "M12 15h8v44h-8Z M25 15h3v44h-3Z M32 15h7v44h-7Z M43 15h3v44h-3Z M50 15h10v44H50Z M68 17h36v3H68Z M68 25h25v3H68Z M68 38h63v1H68Z M68 45h46v2H68Z M68 52h30v2H68Z M12 63h91v2H12Z",
      },
      { color: 2, d: "M120 45h14v10l-9 9h-5Z" },
    ],
  },
  {
    id: "azimuth-cut",
    category: "optics",
    name: { en: "Azimuth cut", ar: "قطاع السمت" },
    mode: "single",
    palette: [paper],
    colorLabels: [ink],
    viewBox: [0, 0, 116, 116],
    paths: [
      {
        color: 0,
        d: "M53 5C25 7 6 27 5 53l6-3C14 29 31 13 52 11Z M63 5l2 6c22 3 39 20 41 41l6 2C111 28 91 8 63 5Z M111 64l-6 2c-4 21-20 37-41 40l-2 6c27-2 46-22 49-48Z M53 112l-2-6c-22-3-37-20-40-40l-6-3c2 26 22 47 48 49Z M79 24 66 56l20-7-48 43 14-34-22 8Z M71 38 46 66l14-6Z M19 29l8-9 2 2-8 9Z M90 91l9-10 2 2-9 10Z",
      },
    ],
  },
];
