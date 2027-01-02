import { openTool, editSelection } from "./studio-panels";
import { setStudioView, selectMobileTab, showEditingTools } from "./studio-controls";
import { expect, test } from "./browser-test";
import en from "../messages/en.json";
import ar from "../messages/ar.json";

test.describe("one-finger camera ownership", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("unoccupied fabric pans in Select, ignores tap jitter and hands off to pinch", async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en/design-studio");
    await selectMobileTab(page, "artwork");
    await page.locator(".ds-library-add").first().click();
    await expect(page.locator(".ds-mobile-sheet[open]")).toHaveCount(0);
    const viewport = page.locator(".ds-viewport"),
      surface = viewport.locator(".ds-garments .ds-editor-surface");
    const start = await surface.evaluate((el) => {
      const r = el.getBoundingClientRect();
      // Opaque sleeve landmarks in both 1774 × 887 originals. The selected
      // object's touch handles and toolbar can cover the whole central torso.
      for (const [u, v] of [
        [500, 390],
        [1260, 380],
        [425, 435],
        [1350, 450],
      ]) {
        const x = Math.round(r.left + (u! * r.width) / 1774),
          y = Math.round(r.top + (v! * r.height) / 887);
        const hit = document.elementFromPoint(x, y);
        if (
          hit instanceof HTMLImageElement &&
          hit.closest(".ds-garments") &&
          hit.currentSrc.endsWith("/fleece-v2/back-black.svg")
        )
          return { x, y };
      }
      throw new Error("No unoccupied sleeve fabric is visible");
    });
    const cdp = await context.newCDPSession(page);
    async function touch(
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      positions: { x: number; y: number }[],
    ) {
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: positions.map((p, i) => ({ ...p, id: i + 1 })),
      });
    }
    const rev = await surface.getAttribute("data-revision");
    const selection = await surface.getAttribute("data-selected");
    expect(selection).toBeTruthy();
    await touch("touchStart", [start]);
    await touch("touchMove", [{ x: start.x + 2, y: start.y + 2 }]);
    await expect(viewport).toHaveAttribute("data-dragging", "false");
    await touch("touchMove", [{ x: start.x + 23, y: start.y + 18 }]);
    await expect(viewport).toHaveAttribute("data-dragging", "true");
    await touch("touchEnd", []);
    await expect(viewport).toHaveAttribute("data-pan-x", "23");
    await expect(viewport).toHaveAttribute("data-pan-y", "18");
    await expect(surface).toHaveAttribute("data-selected", selection!);
    await touch("touchStart", [start, { x: start.x + 34, y: start.y }]);
    await touch("touchMove", [
      { x: start.x - 8, y: start.y },
      { x: start.x + 47, y: start.y },
    ]);
    await expect
      .poll(async () => Number(await viewport.getAttribute("data-zoom")))
      .toBeGreaterThan(100);
    await touch("touchCancel", []);
    await expect(viewport).toHaveAttribute("data-dragging", "false");
    await expect(surface).toHaveAttribute("data-revision", rev!);
    await cdp.detach();
  });
});

for (const locale of ["en", "ar"] as const) {
  test(
    locale + " smart guides snap in garment space and empty drags preserve selection",
    async ({ page }, info) => {
      const copy = { en, ar }[locale].designStudio;
      const side = locale === "en" ? "front" : "back";
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/" + locale + "/design-studio");
      await setStudioView(page, side);
      await openTool(page, "artwork");
      await page.locator(".ds-library-add").first().click();
      const view = page.locator(".ds-viewport"),
        surface = view.locator('.ds-garments [data-editor-side="' + side + '"]');
      const hit = surface.locator(".ds-object-hit"),
        id = await hit.getAttribute("data-object-id");
      const revision = () => surface.getAttribute("data-revision");
      const initial = await revision();
      const bounds = (await view.boundingBox())!;
      const empty = { x: Math.round(bounds.x + 14), y: Math.round(bounds.y + 60) };
      await page.mouse.move(empty.x, empty.y);
      await page.mouse.down();
      await page.mouse.move(empty.x + 38, empty.y + 28, { steps: 5 });
      await page.mouse.up();
      await expect(view).toHaveAttribute("data-pan-x", "38");
      await expect(view).toHaveAttribute("data-pan-y", "28");
      await expect(surface).toHaveAttribute("data-selected", id!);
      expect(await revision()).toBe(initial);
      await page.mouse.click(empty.x, empty.y);
      await expect(surface).toHaveAttribute("data-selected", "");
      await hit.focus();
      await page.keyboard.press("Enter");
      await showEditingTools(page);
      const smart = page.getByRole("button", { name: copy.workspace.smartAlignment, exact: true });
      await smart.click();
      await expect(smart).toHaveAttribute("aria-pressed", "true");
      expect(await revision()).toBe(initial);
      await editSelection(page);
      const input = page.getByRole("spinbutton", { name: copy.editor.centerX, exact: true });
      await input.fill("1000");
      await input.press("Enter");
      const original = await hit.getAttribute("data-transform");
      const rect = (await surface.boundingBox())!,
        item = (await hit.boundingBox())!;
      const x = item.x + item.width / 2,
        y = item.y + item.height / 2;
      const destX = rect.x + rect.width / 2,
        targetY = side === "front" ? 443 : 442;
      const destY = rect.y + (targetY * rect.height) / 887;
      async function drag() {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(destX + 2, destY - 2, { steps: 6 });
        await expect(surface).toHaveAttribute("data-smart-x", "");
        await expect(surface).toHaveAttribute("data-smart-y", "");
      }
      await drag();
      await expect(surface.locator(".ds-center-guide-x")).toHaveCSS("opacity", "0.9");
      await info.attach("registered-center-guides", {
        body: await view.screenshot(),
        contentType: "image/png",
      });
      await page.keyboard.press("Escape");
      await page.mouse.up();
      expect(await hit.getAttribute("data-transform")).toBe(original);
      await drag();
      await page.mouse.up();
      const moved = JSON.parse((await hit.getAttribute("data-transform"))!);
      expect(moved.centerX).toBeCloseTo(887, 6);
      expect(moved.centerY).toBeCloseTo(targetY, 6);
      await expect(surface.locator(".ds-center-guide-x")).toHaveCSS("opacity", "0");
      await expect(view).toHaveAttribute("data-pan-x", "38");
      await page.getByRole("button", { name: copy.workspace.undo, exact: true }).click();
      expect(await hit.getAttribute("data-transform")).toBe(original);
      await page.getByRole("button", { name: copy.workspace.redo, exact: true }).click();
      expect(JSON.parse((await hit.getAttribute("data-transform"))!)).toEqual(moved);
    },
  );
}
