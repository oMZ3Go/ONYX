import { test, expect } from "./browser-test";
import { setStudioView } from "./studio-controls";
import { exportFile, namedSave, raster } from "./fixtures/ox-proof";

test("V6 local conversation changes the actual workspace, garment and text once per turn", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  await p.emulateMedia({ reducedMotion: "reduce" });
  let requests = 0;
  await p.route("**/api/rabbit", (route) => {
    if (route.request().method() === "POST") requests++;
    return route.fulfill({ json: { available: false } });
  });
  await p.goto("/ar/design-studio");
  const shell = p.locator(".ds-page");
  await expect(shell).toHaveAttribute("data-restoring", "false");
  await setStudioView(p, "front");
  if (process.env.ONYX_E2E_DEV === "1")
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await p.keyboard.press("Escape");
  await p.locator(".ds-rabbit:visible,.ds-rabbit-return:visible").first().click();
  const field = p.locator(".ds-conversation form input");
  const replies = p.locator(".ds-chat-log [data-user=false]");
  await expect(field).toBeVisible();
  let n = await replies.count();
  const ask = async (input: string, edits: number) => {
    await field.fill(input);
    await field.press("Enter");
    n++;
    await expect(replies, input).toHaveCount(n, { timeout: 12000 });
    console.log(input, await replies.last().textContent());
    await expect(shell, input).toHaveAttribute("data-undo-count", String(edits));
    return replies.last();
  };
  await expect(await ask("هل يمكنني وضع فلاتر للصورة؟", 0)).toContainText("تأثيرات");
  await ask("اكتب كلمة أزرق", 1);
  const selected = p.locator(".ds-garments .ds-object-hit[aria-pressed=true]");
  const id = (await selected.getAttribute("data-object-id"))!;
  const shape = () => selected.getAttribute("data-transform");
  await ask("غيّر الخط", 1);
  await ask("أميري", 2);
  const amiri = await shape();
  await expect(await ask("اجعل الخط أميري", 2)).toContainText("مطبّق");
  await ask("اجعل الخط Cairo", 3);
  await ask("ارجع خطوة لورا", 2);
  expect(await shape()).toBe(amiri);
  await expect(shell).toHaveAttribute("data-redo-count", "1");
  await ask("Redo", 3);
  await ask("تراجع عن آخر تعديل", 2);
  await ask("خلّي الموقع فاتح", 2);
  await expect(shell).toHaveAttribute("data-theme", "light");
  await expect(await ask("Switch the site to English", 2)).toHaveText(/English/);
  await expect(p).toHaveURL(/\/en\/design-studio/);
  await expect(shell).toHaveCSS("direction", "ltr");
  await expect(shell).toHaveAttribute("data-redo-count", "1");
  await expect(selected).toHaveAttribute("data-object-id", id);
  await ask("Enable dark mode", 2);
  await expect(shell).toHaveAttribute("data-theme", "dark");
  await expect
    .poll(() => p.evaluate(() => document.cookie))
    .toContain("onyx-studio-workspace-theme-v1=dark");
  await ask("أزرق", 3);
  await expect(selected).toHaveAttribute("data-object-id", id);
  await ask("خلّي النص أحمر", 4);
  await ask("لوني المفضّل أسود", 4);
  expect(
    await p.evaluate(() => localStorage.getItem("onyx-rabbit-preferences-v3:guest")),
  ).toContain("black");
  await ask("غيّر لون الموقع للأزرق", 4);
  await expect(shell).toHaveAttribute("data-theme", "dark");
  await ask("كفو، خلي الهودي أبيض", 5);
  await ask("add a crown", 6);
  await ask("select the text", 6);
  await ask("Change the crown to blue", 7);
  await expect(shell).toHaveAttribute("data-theme", "dark");
  await expect(selected).not.toHaveAttribute("data-object-id", id);
  await expect(await ask("اجعل اللغة عربية", 7)).toContainText("بالعربية");
  await expect(shell).toHaveCSS("direction", "rtl");
  await ask("أخفي طاقية الهودي من الخلف", 7);
  await expect(p.locator("#ds-hood-view")).toHaveAttribute("aria-pressed", "true");
  await p.locator("#ds-hood-view").click();
  await expect(p.locator("#ds-hood-view")).toHaveAttribute("aria-pressed", "false");
  await ask("البس الطاقية", 7);
  await expect(p.locator("#ds-hood-view")).toHaveAttribute("aria-pressed", "false");
  await expect(await ask("Switch the site to English", 7)).toHaveText(/English/);
  await expect(replies).toHaveCount(n);
  expect(requests).toBe(0);
  await p.keyboard.press("Escape");
  await namedSave(p, "Local edit");
  const archive = await exportFile(p, info.outputPath("local.ox"));
  const doc = JSON.parse(archive.get("design.json")!.toString());
  const ink = await raster(archive.get("artwork/front.png")!);
  // Both colors must actually appear in the rendered print, with the original retained.
  const visibleInk = new Set<number>();
  for (let i = 0; i < ink.length; i += 4)
    if (ink[i + 3]! > 200) visibleInk.add(ink.readUIntBE(i, 3));
  expect(visibleInk.has(0x2368ce)).toBe(true);
  expect(visibleInk.has(0xd33832)).toBe(true);
  expect(archive.has("assets/images/print-crown.png")).toBe(true);
  expect(doc.garment.color).toBe("white");
  expect(doc.sides.front.objectsById[id]).toMatchObject({
    text: "أزرق",
    fontId: "amiri",
    fill: "#d33832",
  });
});
