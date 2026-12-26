import { test as base, expect } from "@playwright/test";
export { expect } from "@playwright/test";
export type { Page, Locator } from "@playwright/test";

/** Guard the whole suite, including clock-driven tests, against silent browser failures. */
export const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [
    async ({ page, browserName }, use, testInfo) => {
      // Exercise the existing controls and all seam pixel assertions behind the reversible switch.
      if (
        /design-studio-(decoration-surface|garment-parts|edge-wrap|guides|material-pixels|panel-layout|project-roundtrip|project-render|refinement-journey|rendering|rigid-wrap|seams|text-properties|ui-refinements|uploads|vector-project|vectors|wrapped-primitives)\.spec/.test(
          testInfo.file,
        )
      ) {
        await page
          .context()
          .addInitScript(() => Reflect.set(window, "ONYX_ENABLE_WRAP_TOOLS", true));
      }
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        // WebKit ignores Chrome's virtual-keyboard viewport option during HTML parsing.
        // Keep the engine diagnostic in the report alongside its actual keyboard fallback tests.
        if (
          browserName === "webkit" &&
          new URL(page.url()).pathname.endsWith("/design-studio") &&
          message.text() ===
            'Viewport argument key "interactive-widget" not recognized and ignored.'
        ) {
          testInfo.annotations.push({ type: "browser diagnostic", description: message.text() });
          return;
        }
        // The category test deliberately requests this missing route and asserts HTTP 404.
        const expected404 =
          testInfo.title.includes("all category destinations") &&
          message.location().url.endsWith("/categories/unknown") &&
          message.text().includes("404 (Not Found)");
        if (!expected404) errors.push(message.text());
      });
      await use(errors);
      if (errors.length)
        await testInfo.attach("browser-errors", {
          body: JSON.stringify(errors, null, 2),
          contentType: "application/json",
        });
      expect(errors, "Uncaught page or unexpected console errors").toEqual([]);
    },
    { auto: true },
  ],
});
