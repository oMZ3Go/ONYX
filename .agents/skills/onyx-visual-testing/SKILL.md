---
name: onyx-visual-testing
description: Verify ONYX Studio behavior and appearance with Playwright, screenshots, touch journeys, traces, and pixel comparisons. Use for UI or rendering regressions and browser evidence.
---

# ONYX visual testing

- Use the repository's [Playwright config](../../../playwright.config.ts), `e2e/` specs and helpers, and `npm run test:e2e -- <spec>`. The wrapper resolves the existing local browser cache. The default suite uses the production server after `npm run build`. `ONYX_E2E_DEV=1` selects the dev server. Set the environment variable with the current shell's syntax.
- Start from a fresh isolated context. Observe console errors, uncaught page errors, and failing relevant requests. Inspect the real rendered route, use stable accessible controls or existing editor hooks, and use actual touch events on the touch workflow. Record viewport, DPR, locale, theme, route, build mode, and the action sequence. Close contexts, browser, and any test server you started.
- Capture before and after at matched states with data, fonts, images, and motion settled. Inspect the full workspace and the affected element or canvas crop. Use Arabic RTL and English LTR, light and dark, desktop, narrow phone, and short landscape as applicable. Exercise the complete affected journey and its return or cancellation path.
- Assert outcomes that matter, such as a persisted transform, hit ownership, restored focus, preserved revision, or reversible layer order. For raster output compute an independent reference, cover expected paint and forbidden regions, and use only justified tolerance. Screenshots and pixel assertions answer different questions. Review both for visual changes.
- Run a focused spec during diagnosis, then the relevant regression suite after stabilization. Diagnose failures using the trace, event order, image/font readiness, and observable app state before changing waits or assertions. Preserve established test guarantees. Record exact commands, scope, pass or fail counts, and minimal reproducible evidence, with visual observations based on the captures.
