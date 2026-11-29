import { expect, test } from "./browser-test";
import { showEditingTools } from "./studio-controls";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

test("phone text author changes font, ink, outline and content and returns to the artwork", async ({
  page,
}) => {
  const copy = ar.designStudio;
  await page.goto("/ar/design-studio");
  await page.locator("#ds-toggle-library").tap();
  await page.locator("#ds-tool-text").tap();
  const draft = page.locator(".ds-text-library:visible");
  await draft.locator("textarea").fill("دمشق ONYX");
  await draft.locator("select[data-font]").selectOption("reem-kufi");
  await draft.locator(".ds-text-add").tap();
  const sheet = page.locator(".ds-panel-dialog");
  await sheet.getByRole("button", { name: copy.arrangement.properties, exact: true }).tap();
  const inspector = sheet.locator(".ds-text-inspector");
  await inspector.locator("summary").filter({ hasText: copy.textTools.appearance }).tap();
  const ink = inspector.getByRole("textbox", { name: copy.textTools.ink + " · HEX", exact: true });
  await ink.fill("#df9b5c");
  await ink.press("Enter");
  await inspector.getByRole("checkbox", { name: copy.textTools.stroke, exact: true }).check();
  const outline = inspector.getByRole("spinbutton", {
    name: copy.textTools.strokeWidth,
    exact: true,
  });
  await outline.fill("4");
  await outline.press("Enter");
  await inspector.getByRole("button", { name: copy.textEditing.edit, exact: true }).tap();
  const editor = page.locator(".ds-native-text-dialog[open]");
  const revised = "دِمَشق ONYX 42";
  await editor.locator("textarea").fill(revised);
  await editor.getByRole("button", { name: copy.textEditing.apply }).tap();
  await expect(sheet.locator(".ds-content-excerpt")).toHaveText(revised);
  await expect(inspector.locator("select[data-font]")).toHaveValue("reem-kufi");
  await expect(ink).toHaveValue(/#df9b5c/i);
  await expect(outline).toHaveValue("4");
  await sheet.getByRole("button", { name: copy.closePanel, exact: true }).tap();
  await expect(sheet).toBeHidden();
  await expect(page.locator(".ds-garments .ds-object-hit")).toHaveAttribute("aria-pressed", "true");
});

test("phone workspace user changes panels, pans in Hand, changes sides, fits and leaves fullscreen", async ({
  page,
  context,
}) => {
  const copy = en.designStudio;
  await page.goto("/en/design-studio");
  await page.locator("#ds-toggle-library").tap();
  await page
    .locator(".ds-panel-dialog")
    .getByRole("button", { name: copy.layers.title, exact: true })
    .tap();
  await expect(page.locator(".ds-panel-dialog .ds-editor-layers")).toBeVisible();
  await page.locator(".ds-sheet-close").tap();
  await showEditingTools(page);
  await page.locator(".ds-hand").tap();
  await page.getByRole("button", { name: copy.workspace.zoomIn, exact: true }).tap();
  const viewport = page.locator(".ds-viewport");
  const panBefore = await viewport.getAttribute("data-pan-x");
  const rect = (await viewport.boundingBox())!;
  const contact = { id: 1, x: rect.x + rect.width / 2, y: rect.y + rect.height / 3 };
  const client = await context.newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [contact] });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ ...contact, x: contact.x + 48 }],
  });
  // Hold the final point before lifting. An instantaneous 48px fling can make
  // Chromium consume the following tap as a kinetic-scroll stop, even on a blank page.
  await page.waitForTimeout(180);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
  await expect(viewport).not.toHaveAttribute("data-pan-x", panBefore!);
  await page.getByRole("button", { name: copy.workspace.front, exact: true }).tap();
  await expect(page.locator(".ds-garments")).toHaveAttribute("data-view", "front");
  await page.getByRole("button", { name: copy.workspace.fit, exact: true }).tap();
  await expect(viewport).toHaveAttribute("data-zoom", "100");
  await expect(viewport).toHaveAttribute("data-pan-x", "0");
  await page.locator("#ds-fullscreen").tap();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "true");
  await page.locator("#ds-fullscreen").tap();
  await expect(page.locator(".ds-page")).toHaveAttribute("data-focus", "false");
  await expect(page.locator(".ds-page")).toHaveAttribute("data-document-revision", "0");
});
