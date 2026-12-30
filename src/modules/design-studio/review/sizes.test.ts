import { describe, expect, it } from "vitest";
import { fixtureStudioCatalog as catalog } from "../catalog/fixtures";
import { EditorController } from "../editor/controller";
import { createEditorProject } from "../editor/migration";
import { parseEditorProject } from "../editor/validation";
import { editableSignature, prepareProject } from "../projects/project-session";
import { captureProject } from "../projects/project-types";
import type { StudioCatalog } from "../types";
import { chooseSize, isQuantity, reviewQuantity, reviewSizes } from "./sizes";

const project = createEditorProject(catalog, "onyx-hoodie", "hoodie-black", {
  id: "review-design",
  now: "2026-01-01T00:00:00.000Z",
});

describe("review selection", () => {
  it("replaces only the active line and requires an explicit addition for extra sizes", () => {
    const large = chooseSize([{ sizeId: "M", quantity: 2 }], "L");
    expect(large).toEqual([{ sizeId: "L", quantity: 2 }]);
    expect(chooseSize(large, "L")).toBe(large);
    expect(chooseSize([], "L", "add")).toEqual([]);
    const pair = chooseSize(large, "S", "add");
    expect(pair).toEqual([{ sizeId: "S", quantity: 1 }, ...large]);
    expect(chooseSize(pair, "L", "add")).toBe(pair);
    const updated = chooseSize(chooseSize(pair, "L"), "XL");
    expect(updated).toEqual([
      { sizeId: "XL", quantity: 2 },
      { sizeId: "S", quantity: 1 },
    ]);
    expect(chooseSize(updated, "S")).toEqual([pair[0], updated[0]]);
  });
  it("defaults old designs to no size and one item, with no manufactured dimensions", () => {
    expect(project.garment.sizeId).toBeNull();
    expect(project).not.toHaveProperty("review");
    expect(reviewQuantity(project)).toBe(1);
    const sizes = reviewSizes(project, "en", catalog);
    expect(sizes.map(({ id }) => id)).toEqual(["S", "M", "L", "XL", "XXL"]);
    expect(sizes.every((size) => size.available && !size.measurements)).toBe(true);
    expect(reviewSizes({ ...project, catalogRevision: "retired" }, "en", catalog)).toEqual([]);
    expect(
      reviewSizes(
        { ...project, garment: { ...project.garment, variantId: "other" } },
        "en",
        catalog,
      ),
    ).toEqual([]);
    expect(
      reviewSizes(
        { ...project, garment: { ...project.garment, productId: "other" } },
        "en",
        catalog,
      ),
    ).toEqual([]);
  });
  it("binds labels, availability and optional supplier measurements to one catalog variant", () => {
    const product = catalog.products[0]!;
    const variant = product.variants[0]!;
    const testCatalog: StudioCatalog = {
      ...catalog,
      products: [
        {
          ...product,
          variants: [
            {
              ...variant,
              sizes: [
                { id: "S", label: { en: "Small", ar: "صغير" }, available: false },
                {
                  id: "L",
                  label: { en: "Large", ar: "كبير" },
                  available: true,
                  measurements: { unit: "in", length: 25 },
                },
              ],
            },
          ],
        },
      ],
    };
    expect(reviewSizes(project, "ar", testCatalog)).toEqual([
      { id: "S", label: "صغير", available: false },
      { id: "L", label: "كبير", available: true, measurements: { unit: "in", length: 25 } },
    ]);
    const controller = new EditorController(project, testCatalog);
    expect(controller.setReview("S", 2)).toBe(false);
    expect(controller.setReview("M", 2)).toBe(false);
    expect(controller.setReview("L", 2)).toBe(true);
  });
  it("validates quantities and rejects extra untrusted review metadata", () => {
    const controller = new EditorController(project, catalog);
    const before = controller.getSnapshot();
    for (const bad of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(isQuantity(bad)).toBe(false);
      expect(controller.setReview("L", bad)).toBe(false);
      expect(() => parseEditorProject({ ...project, review: { quantity: bad } })).toThrow(
        "review.quantity",
      );
    }
    expect(controller.getSnapshot()).toBe(before);
    expect(controller.setReview(null, Number.MAX_SAFE_INTEGER)).toBe(true);
    for (const review of [null, {}, { quantity: "1" }, { quantity: 2, price: 42 }])
      expect(() => parseEditorProject({ ...project, review })).toThrow();
  });
  it("keeps size and quantity through artwork undo, color redo and a saved snapshot", async () => {
    const controller = new EditorController(project, catalog);
    const signature = () => editableSignature(controller.getSnapshot().project, []);
    const initial = signature();
    controller.setReview(null, 4);
    expect(signature()).not.toBe(initial);
    controller.setReview(null, 1);
    expect(signature()).toBe(initial);
    controller.add("front", "crown", "pocket");
    controller.setHoodieColor("blue");
    controller.history("undo");
    const before = controller.getSnapshot();
    expect(controller.setReview("L", 2)).toBe(true);
    const next = controller.getSnapshot();
    expect(next.undoCount).toBe(before.undoCount);
    expect(next.redoCount).toBe(before.redoCount);
    expect(next.project.sides).toBe(before.project.sides);
    expect(next.project.revision).toBe(before.project.revision + 1);
    expect(controller.setReview("L", 2)).toBe(false);
    expect(controller.getSnapshot()).toBe(next);
    controller.history("redo");
    expect(controller.getSnapshot().project.garment).toMatchObject({ color: "blue", sizeId: "L" });
    controller.history("undo");
    controller.history("undo");
    expect(controller.getSnapshot().project.sides.front.layerOrder).toHaveLength(0);
    expect(controller.getSnapshot().project.garment.sizeId).toBe("L");
    controller.history("redo");
    expect(controller.getSnapshot().project.sides).toEqual(before.project.sides);
    const snapshot = captureProject(controller, new Map());
    controller.setReview("S", 6);
    const restored = await prepareProject(snapshot, catalog, new AbortController().signal);
    expect(restored.getSnapshot().project).toMatchObject({
      garment: { sizeId: "L" },
      review: { quantity: 2 },
    });
    expect(restored.getSnapshot().project.sides).toEqual(before.project.sides);
  });
});
