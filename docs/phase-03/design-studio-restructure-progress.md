# Studio workspace review · December 18, 2026

Started on `feat/studio-refinement-review-size` at `c219f3474bfb92f1d7a9f0a60fddc85594d7e9c7`. The only initial change was the developer’s allowedDevOrigins in next.config.ts. The initial HEAD, binary patch and exact config copy are in ignored .cache/restructure. Work stays local.

## Recovery and comparison

Node 24.22.0, npm 11.19.1, Windows, Next production build. Reviewed Studio handoff, decisions, security, Review & Size, local originals, .ox and current editor integration. Captured the original desktop, RTL and phone workflows on port 3146, plus two CSS experiments on the running page. Baseline measurements and screenshots are in .cache/restructure/before. Measurements use Edge at 1366 × 768 with three isolated runs per profile. The second profile combines fourfold CPU throttling with DPR 2. WSL is unavailable.

The two original sidebars and rails compress the black hoodie against a dark background. A graphite study separates chrome from work, but loses the landing page’s blue character. The lighter petroleum study opens the area around the sleeves and keeps the original brush. Use it for Main with quieter controls. Keep the graphite option independent. References include [Penpot workspace organization](https://help.penpot.app/user-guide/first-steps/the-interface/), [Illustrator contextual properties](https://helpx.adobe.com/illustrator/using/properties-panel.html) and [WAI menu keyboard behavior](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/). Reuse the head and paws from the local ONYX Assistant SVG. No assistant script.

## Integration and inspection · December 19

Integrated the new Main, Light and Dark tokens and the responsive workspace. The desktop panels stay mounted while the grid moves them. A versioned layout preference handles migration, resizing, order, independent collapse and first use. The editor retains the document, history and selection. The header, workflow, inspector, text configuration, library and toolbars now share controls across tasks. Adaptive effects sample active interaction windows. Camera fitting and render quality have separate tests.

Changes span src/modules/design-studio, the localized page, messages, public/brand/onyx-rabbit.png and e2e helpers and specs. No dependency changes. The second production build succeeded. An exploratory Chromium run is migrating old selectors. The first screenshot tour reproduced a zero-duration dialog reversal when automatic effects stepped down. Guarded this code and moved the preview note into the bottom toolbar to preserve garment fit on selection. Intermediate logs, recordings and 14 viewport studies are in .cache/restructure. A floating point minimum in the stack was rounded after a unit failure. No release conclusion yet.

## Verification checkpoint · December 20

Restored the geometry handle positioning rules after an occlusion surfaced in the ring grip test. The artwork stepper and checkout actions no longer overlap on a 667 × 375 landscape screen. Both language tests cover 560 through 915 CSS pixels. Project round-trip fixtures use explicit Layers navigation and independent lock and visibility controls. The 200% camera case returns to Select before checking the original hit target.

Build 4 completed npm run check with 308 passing tests. The dedicated catalog, material and upload integrity run passed all 40 cases. The production suite is running with 536 cases. The ignored .cache/restructure/index.html comparison links full-resolution images and WebM tours, with a separate file inventory. Edge medians and tails are in comparison.json. The first startup comparison included a pre-connect delay unique to Edge in this session. A second control build of the original revision is available for paired Chromium measurements.

The full dependency audit flagged GHSA-rfgr-cjwv-66j6 and GHSA-p4f5-76q4-ffq7. The production audit flagged only the former. The automatic lockfile repair changes 31 entries, including the build toolchain. The candidate is isolated under .cache/restructure/audit-preview. Neither project dependency file changed.

Next verify the color region legends and RTL scroll bounds on a fresh gate, repeat the affected checks and run the final suite. Capture paired and stress measurements without other workloads and verify the review server after the final build.

## Cross-browser checkpoint · December 20

Build 4 completed all 536 Chromium cases. Further visual inspection revealed missing sticker region labels and an overflowing hidden legend in RTL. Build 5 corrected both. In the focused WebKit run, the Arrange trigger did not receive focus on a pointer click, so closing the dialog left focus on the page. Build 6 explicitly focuses the opener before showing the dialog. The Smart Alignment test waits for the fitted viewport and checks both states of the toolbar button before checking Settings.

Build 6 passed npm run check with 308 unit tests in 38 files. The focused production runs passed 46 Chromium cases, 18 Firefox cases and 18 WebKit cases. The latest 70 screenshots across 14 viewports and three recordings use this build. No page or console errors or horizontal excess in the measured controls. Next finish the isolated performance runs, the full production regression on build 6 and the local review check. Keep the comparison control server separate from the preview.

## Performance evidence · December 20

The first measurement script used the last zoom-group button. The original toolbar ended in Fit, so those comparative results were discarded. Rebuilt the original revision on a separate local port with the original catalog and fonts. Reran all 24 production measurements with Zoom in identified by its accessible label. Checks require 200% zoom and document revision 18 after eight placements and five undo/redo pairs. Edge compares the default layouts. The alternating Chromium runs use Split Sides with 320 px panels on both versions. Each profile has three independent 1366 × 768 sessions per build. The second profile combines 4× CPU slowdown with DPR 2. No other test suite ran during these measurements.

| Median / p95 · ms                      |        Original |         Build 6 |
| -------------------------------------- | --------------: | --------------: |
| Edge fitted viewport, native           |   270.8 / 511.3 |   215.1 / 347.6 |
| Edge fitted viewport, slowed           |   1238 / 1274.3 | 1010.9 / 1021.8 |
| Edge frame interval, slowed            |      6.1 / 42.4 |      6.1 / 18.1 |
| Edge recorded input events, slowed     |        64 / 168 |        56 / 104 |
| Edge zoom command, slowed              |         62 / 83 |        62 / 118 |
| Chromium fitted viewport, slowed       | 1354.3 / 1368.8 |   1007 / 1188.8 |
| Chromium frame interval, slowed        |     16.7 / 50.1 |       16.7 / 50 |
| Chromium recorded input events, slowed |        80 / 176 |        72 / 136 |
| Chromium zoom command, slowed          |       118 / 167 |       132 / 174 |
| Chromium appearance command, native    |        87 / 100 |       320 / 350 |

Fitting excludes time spent choosing a layout. Image availability is natural width, not a paint timestamp. Three load samples make p95 the maximum. Commands include Playwright input and two animation frames. Changing theme now includes opening and choosing from a menu, so it takes longer. The default 1366 px back-view image grew from 498 to 843 CSS pixels at fit. The zoom tail also rose in the matched layout, so image size alone cannot explain it. Slowed Chromium had fewer long tasks (median 53 to 30), while p95 frame interval was almost unchanged. Input samples use Event Timing with a 16 ms threshold. Counts of width and height setter calls proxy canvas work and do not count actual GPU allocations. JS heap samples depend on garbage collection.

The separate stress session used a 3840 × 2160 synthetic upload, 12 catalog placements, seam wrapping and five bilingual texts with outlines and shadows. All 18 elements remained after editing. The slowest tested gesture was changing panel width in 12 steps at 4× CPU and DPR 2 (1218 / 1387 ms for the full gesture). Automatic effects ended at Balanced under this load. Verify performance on physical low-memory touch devices. Numeric results and raw samples are under .cache/restructure in comparison.json, paired/summary.json and stress-summary.json. The original uncorrected before/perf.json is excluded from the review gallery.

## Final regression and handoff · December 20

On build 6 the complete Chromium suite ran 536 cases in 10.1 minutes. 535 passed together. The English landing-page category animation case reported net::ERR_NO_BUFFER_SPACE for the 1080 px hero image. The trace identified the failing URL, which subsequently returned HTTP 200. Reran the entire art-direction.spec.ts alone with one worker and no test changes. All seven passed in 25.9 seconds. All cases have a passing result on this build, with one transient failure in the combined run. No suppressed console errors or skipped tests. Logs in .cache/restructure include check6, full6, landing6, focused6, firefox6 and webkit6.

The 123-file inventory in .cache/restructure/inventory.txt excludes the pre-existing machine setting. It covers the locale page, Studio components, state, editor controls, tests, translations, Playwright setup, the rabbit and this record. No dependencies changed. The gallery at .cache/restructure/index.html includes the original-resolution stills, three playable WebM recordings and performance tables. Its 182 local references resolved. The portable ONYX-studio-review.zip contains 91 checked files. Only synthetic content and catalog artwork are used for evidence.

Review locally at [Arabic](http://127.0.0.1:3143/ar/design-studio) and [English](http://127.0.0.1:3143/en/design-studio). Next check touch gestures, memory pressure, keyboard behavior and thermal performance on physical phones and the expensive panel resizing on low-end hardware. Linux was unavailable. Dependency upgrades require separate validation. 3D rendering and Order remain unavailable, and catalog pricing is pending. No commit or publication.
