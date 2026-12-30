import { describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { createEditorProject } from "../editor/migration";
import { EditorController } from "../editor/controller";
import { parseEditorProject } from "../editor/validation";
import { calculateQuote, catalogReview, reviewSnapshot, type ReviewConfiguration } from "./pricing";
import { selectedLines } from "./sizes";

const project = createEditorProject(catalog, "onyx-hoodie", "hoodie-black", {
  id: "sizing",
  now: "2026-01-01T00:00:00.000Z",
});
const preview = catalogReview.read(catalog, project)!;
const fixture: ReviewConfiguration = {
  ...preview,
  version: "example",
  quantityLimit: 5,
  variant: {
    ...preview.variant,
    availability: "available",
    price: { minorUnits: 2400, currency: "USD", scale: 2 },
    pricing: {
      version: "example",
      adjustments: { XXL: 200 },
      printing: {
        front: { minorUnits: 500, basis: "order" },
        back: { minorUnits: 600, basis: "piece" },
        bundle: { minorUnits: 800, basis: "piece" },
      },
    },
  },
};
const lines = [
  { sizeId: "M", quantity: 2 },
  { sizeId: "L", quantity: 1 },
];
const snapshot = reviewSnapshot(project, fixture, lines, ["front", "front", "back"]);
describe("Review quote", () => {
  it("counts unique inked faces, bills the bundle only and never includes project assets", () => {
    expect(snapshot.lines.map((l) => l.sizeId)).toEqual(["L", "M"]);
    expect(snapshot.regions).toEqual([{ side: "front" }, { side: "back" }]);
    expect(snapshot).not.toHaveProperty("assets");
    expect(calculateQuote(snapshot, fixture)).toMatchObject({
      version: "example",
      revision: project.revision,
      pieces: 3,
      garment: { minorUnits: 7200 },
      printing: { minorUnits: 2400 },
      subtotal: { minorUnits: 9600 },
      warnings: [],
      available: true,
    });
  });
  it("uses explicit order versus piece charges, size adjustments and a single half-up conversion", () => {
    const single = reviewSnapshot(
      project,
      fixture,
      [{ sizeId: "XXL", quantity: 2 }],
      ["front", "front"],
    );
    const config = {
      ...fixture,
      variant: {
        ...fixture.variant,
        pricing: {
          ...fixture.variant.pricing!,
          conversion: {
            currency: "JPY",
            scale: 0,
            source: "test only",
            numerator: 1,
            denominator: 8,
          },
        },
      },
    };
    expect(calculateQuote(single, config)).toMatchObject({
      garment: { minorUnits: 5200 },
      printing: { minorUnits: 500 },
      converted: { minorUnits: 713 },
    });
    expect(calculateQuote({ ...single, regions: [] }, config).subtotal?.minorUnits).toBe(5200);
    expect(
      calculateQuote({ ...single, regions: [{ side: "back" }] }, config).printing?.minorUnits,
    ).toBe(1200);
  });
  it("rejects unavailable sizes, invalid quantities and incomplete or unsafe prices", () => {
    expect(calculateQuote(snapshot, preview)).toMatchObject({
      subtotal: null,
      available: false,
      warnings: ["preview", "pricing"],
    });
    for (const input of [
      [...lines, lines[0]!],
      [{ sizeId: "S", quantity: 6 }],
      [{ sizeId: "X", quantity: 1 }],
      [{ sizeId: "M", quantity: 0.5 }],
    ]) {
      expect(calculateQuote({ ...snapshot, lines: input }, fixture)).toMatchObject({
        available: false,
        subtotal: null,
      });
    }
    const variant = fixture.variant;
    for (const patch of [
      { pricing: undefined },
      { sizes: variant.sizes?.map((s) => ({ ...s, available: false })) },
      { price: { ...variant.price!, currency: "?" } },
      { price: { ...variant.price!, minorUnits: Number.MAX_SAFE_INTEGER } },
    ])
      expect(
        calculateQuote(snapshot, { ...fixture, variant: { ...variant, ...patch } }).subtotal,
      ).toBeNull();
  });
  it("retains multiple sizes outside artwork history and validates extra lines at import", () => {
    const editor = new EditorController(project, catalog);
    editor.add("front", "crown", "pocket");
    editor.history("undo");
    expect(editor.setReview("M", 2, lines.slice(1))).toBe(true);
    editor.history("redo");
    const saved = parseEditorProject(editor.getSnapshot().project);
    expect(selectedLines(saved)).toEqual(lines);
    for (const bad of [
      [lines[0]],
      lines.slice(1).map((l) => ({ ...l, quantity: 0 })),
      [lines[1], lines[1]],
      [{ ...lines[1], price: 0 }],
    ]) {
      expect(() =>
        parseEditorProject({ ...saved, review: { quantity: 2, otherSizes: bad } }),
      ).toThrow();
    }
  });
});
