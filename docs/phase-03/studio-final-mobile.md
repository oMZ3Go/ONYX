# Final mobile workspace · December 2, 2026

## Local review

The final production regression passed all 416 cases on Windows and all 416 on Ubuntu, with zero skipped, flaky or unexpected cases. Windows took 35m03s and Ubuntu took 15m09s. Both platforms used two Chromium workers. The combined working tree contains 87 modified tracked files and 13 untracked files. The index is empty and the branch matches its upstream at `804197802a42a898c740a191e1a49b683dd2118d`.

The next step is owner review of the bottom sheet, short-screen layers and garment preview. The exact browser-tested Windows production build is available locally. [English Studio](http://127.0.0.1:3114/en/design-studio) · [Arabic Studio](http://127.0.0.1:3114/ar/design-studio)

The local evidence gallery at `.cache/final-mobile/review.html` contains 122 figures and 244 validated image references and links. The two complete Playwright HTML reports are in `.cache/final-mobile/windows-full2/html` and `.cache/final-mobile/linux-full/html`. The app and verification work are ready for review. Physical-device checks remain open.

## Starting point and evidence

The local feature branch is `feat/design-studio-editor` at `804197802a42a898c740a191e1a49b683dd2118d`. The previous reference implementation contributed 47 modified tracked files and seven new files. The index was empty. An ignored source snapshot and a separately served copy of its production build are in `.cache/final-mobile`. The earlier 410-test results apply to that starting build.

Group A captured live English and Arabic views at phone, landscape, tablet and desktop sizes in `.cache/final-mobile/before`. Its review.json pairs each screenshot with viewport, garment and sheet bounds. At 320 × 568 the prior workspace collapsed the editing tools into one launcher. At 1024 × 640 the two open desktop columns left a roughly 200px-wide garment. The submitted screenshots also show the duplicate mobile destinations, an oversized view selector and color configuration interrupting sticker rows.

## Implementation groups

| Group | Requirement                                                          | Status                              |
| ----- | -------------------------------------------------------------------- | ----------------------------------- |
| A     | Recover work and capture the running baseline                        | Captured                            |
| B     | 0 · Two upper destinations, one bottom panel, direct context actions | Verified in focused production runs |
| C     | 1 · Equal rail gaps, active indicator, separate magnet               | Verified in focused production runs |
| D     | 2, 4, 5, 6 · Surfaces, button hierarchy, scrollbars, iconography     | Verified in focused production runs |
| E     | 3 · Responsive fit and preservation of manual camera                 | Verified in focused production runs |
| F     | 7 · Shared shape and sticker configuration                           | Verified in focused production runs |
| G     | Integration, performance, regression and visual review               | Verified on Windows and Ubuntu      |

The physical left tool rail and selection-dependent actions follow familiar tablet editing conventions. Keyboard controls use native buttons, localized names and visible focus. The design review distinguishes hit-target size from visible icon size. [Illustrator on iPad](https://helpx.adobe.com/illustrator/ipad/get-started/overview-and-setup/workspace-on-iPad.html) · [W3C toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) · [WCAG target spacing](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)

## Integration checkpoint

The separate phone size preference reads any saved compatible size. Legacy left, right, floating and above placements resolve to bottom. Desktop layouts keep their stored widths, panel order and collapse choices. A fresh 1024 × 640 laptop now fits a 275 × 138px garment in the first integrated capture, up from 200 × 100px.

The 44px tools use a 5px desktop inset and gap and a 210ms lower-indicator transition. A short-phone experiment exposed an overlap between the detached magnet and History with a two-column left rail. The compact upper-left arrangement kept both operable. Refining the 320 × 568 text layout increased its garment image from 46 × 23 in the intermediate build to 194 × 97. The 390 × 844 text capture measured 264 × 132 with a two-column physical-left rail. The actual Chrome 80%, 90%, 100%, 110%, 125%, 150% and 200% zoom series kept the fitted camera at 100%, all tested editing targets at 44 CSS pixels and zero horizontal overflow.

The baseline Fold register editor occupied 215px on desktop and 254px on an Arabic phone inside the sticker grid. The revised workflow opens a configuration area above the collection. Both modes open on their gallery. At 390 × 844 the first shape row moved from y775 in the original production build to y485 in the revised layout. The full-window preview keeps its 290ms opening and 200ms closing brush.

The integrated pilot passed native Firefox and WebKit mobile journeys in both languages on Ubuntu. Image integrity checks matched all six original artwork and garment files, the catalog manifest and 30 font files. Raw development probes, zoom captures and production report folders are under `.cache/final-mobile`.

## Usability measurements

The comparison used fresh English dark-theme sessions, Windows production Chromium, DPR 2 and real browser touch events. Each of the three tasks started with the sheet closed. The selected Layers measurement placed the first catalog item, opened Layers and sampled a 65 × 65 grid against the garment's source alpha and browser hit targets. It measures the visible garment that actually takes editor input. Sizes and scroll distances below use CSS pixels.

| From the preserved local build to the new workspace    |            320 × 568 |             390 × 844 |             667 × 375 |
| ------------------------------------------------------ | -------------------: | --------------------: | --------------------: |
| Reach Hand, taps                                       |                2 → 1 |                 1 → 1 |                 2 → 1 |
| Reach Upload, taps                                     |                1 → 2 |                 1 → 2 |                 1 → 2 |
| Browse, place, inspect Layers and close, taps          |                4 → 5 |                 4 → 5 |                 7 → 5 |
| Visible Artwork list height                            |             69 → 107 |             125 → 201 |               17 → 93 |
| Minimum scroll to reveal the entire first Add button   |             129 → 91 |               91 → 15 |             154 → 112 |
| Fitted hoodie with sheet closed                        | 288 × 144 → 186 × 93 | 358 × 179 → 256 × 128 | 300 × 150 → 312 × 156 |
| Opaque hoodie area reachable with selected Layers open |            0% → 100% |          41.5% → 100% |             0% → 100% |

Reserving space for tools costs initial garment width on portrait phones. It keeps all sampled selected-garment pixels exposed beside the sheet. At 390 × 844, opening Layers with an object selected now shows a 264 × 132 garment, previously 254 × 127. In short landscape it shows 110 × 55, previously 34 × 17. Upload takes a second tap from a fresh workspace. Reopening the Library restores its active section. The initially closed workspace fell from 505 DOM elements to 438–441 across these sizes.

## Implementation and regression coverage

- **Workspace and preferences.** The top destinations share a single bottom sheet. The compact size preference is stored independently from desktop arrangement. The left tool bank adapts to stage height. The enabled grid exposes a separate magnet. The selection toolbar reserves the physical right side. The bottom camera toolbar cycles Front, Back and Both and announces the current and next views in both languages.
- **Panel and button styling.** Studio surface, border, radius, button and indicator tokens cover the Library, Properties, Layers, popovers and overlays. Press and hover keep the same hit rectangles. Inspector and layer actions use the existing localized icon system. Native scrollbar feedback covers Studio and storefront scrollers. A bounded offset check restores idle styling when a native touch sequence ends without a browser scrollend event.
- **Camera and rendering.** Initial Fit uses the actual editor viewport. Independent desktop column defaults give the laptop canvas more room. Browser zoom, editor zoom, resolution and stored object geometry are tested independently. Ctrl/Command-wheel remains available to the browser. At 125% browser zoom, DPR 1, 2 and 3 produced matching CSS positions and appropriately scaled backing stores.
- **Creative work.** All 15 shapes share one grid. Stickers retain their collections. Inspecting either kind opens configuration above the gallery. Returning restores focus to the originating card. The editor exposes only genuine editable regions. Explicit insertion preserves side, geometry, color and a single undo step. A separate Arabic test used the two-region Fold register sticker at its source viewBox of 128 × 114.
- **Corrections during review.** The right contextual menu needed to open inwards. A History popover had intercepted nearby taps on short screens. The active Fullscreen hover state had obscured its selected indicator. The first production screenshot review also exposed a mobile wrapper scrolling by 50px on focus, moving the entire tab row and putting Collection under Close. The Library content now owns that scroll. At 667 × 375 the new tab layout gives the longest localized label its measured width. At 320px the English label fits in two lines. Ten viewport-and-language combinations check text bounds, touch target size and hit ownership after sticker configuration, return focus and text entry.
- **Test migrations.** Retired mobile docking, direct Upload/Layers and Edit Tools selectors were replaced with operator journeys through the two actual destinations, the direct tool bank and the cycling control. Orientation and sheet-size tests wait for the requested end geometry. Coverage retains native touch, focus, history, layer and independent face assertions. Desktop column resizing exposed an early measurement on the second animation frame. A production trace showed the compact canvas backing resize on the fourth frame after release. The test now waits for the correct backing-to-CSS dimensions and continues to require zero writes at all 16 drag samples, exactly two compact writes on release and zero expanded writes.

## Evidence and limits

The local review gallery at `.cache/final-mobile/review.html` pairs refreshed production captures with the preserved build at all 13 requested sizes. It includes the submitted screenshots, both directions, both themes, DPR 1–3, selected and unselected garments, creative panels, fullscreen, desktop Arrange, browser zoom and engine-specific captures. The gallery includes whole-garment and magnified receiving-flank images for every one-pixel movement. Measurements are in `.cache/final-mobile/wrap-pixel/final-measurements.json`, with the comparative sequences and diagonal cross-sections beside it.

![Previous and revised Arabic Text panels, configured sticker, selected artwork, and laptop Fit](../spikes/evidence/studio-final-mobile/workspace-comparison.webp)

The browser runs emulate touch and keyboard viewport changes. Physical phone keyboards, human assistive-technology use, Apple-device Safari and sustained operation on low-memory devices still need device review. Wrap Across retains the V4 registered photo mapping, curved seams and finite receiving area. Physical garment and print registration remain uncalibrated.

## Production environment

### Rendering performance

The measurements compare the preserved Windows production build with the final review build. Mobile used a 390 × 844 touch viewport and desktop used 1440 × 900. Each ran at native speed and with 4× Chromium CPU throttling in a quiet measurement window. Frame intervals come from requestAnimationFrame. Memory figures use JS heap after garbage collection. Native thumb visual verification used its own browser configuration with Chromium's headless scrollbar hiding disabled.

| Interaction, frame interval p95            | Previous → final at 4× CPU |
| ------------------------------------------ | -------------------------: |
| Mobile Library open/close                  |              50.0 → 33.4ms |
| Mobile Library/Properties switching        |              50.0 → 33.3ms |
| Mobile garment view changes                |              50.0 → 50.0ms |
| Mobile mixed text and color editing        |              16.8 → 16.7ms |
| Mobile shape / sticker preview             |       16.8 → 16.8ms apiece |
| Mobile native sticker scrolling            |              16.7 → 33.4ms |
| Mobile object drag, camera pan and toolbar | 16.7–16.8ms on both builds |
| Desktop Arrange open/close                 |              66.7 → 50.0ms |
| Desktop tool selection                     |              33.3 → 16.8ms |
| Desktop zoom                               |              33.4 → 33.3ms |
| Desktop mixed text/color draft             |              33.3 → 33.3ms |

Across all ten mobile interactions, native-speed frame p95 measured 16.7–16.8ms on the final build. Native desktop Arrange measured 33.4ms on both builds. Eight mobile panel switches eliminated eight canvas width and eight height writes. Six garment view changes used 48 canvas creations, 125 width writes, 125 height writes and 22 explicit decodes in both versions. Desktop overlays, tool selection and draft editing performed zero backing-size writes and zero explicit image decodes. Final mobile heap measured 8.99MiB at native speed and 8.94MiB throttled, previously 9.24 and 9.21MiB.

Throttled native scrolling took longer at the 95th percentile. The final mobile shape and sticker previews returned to 16.8ms at 4×. The desktop draft frame p95 remained at 33.3ms while its input-to-second-frame p95 went from 97.7 to 103.3ms. The mobile picker's input-to-preview p95 went from 7.2 to 11.8ms over 18 edits. The first mobile panel opening overlapped three asynchronous canvas creations and ten explicit decodes in the throttled sample. Subsequent panel switches, drag, pan, scrolling, preview and tool toggles recorded zero creations, size writes and explicit decodes. On mobile, controlled trials alternated scrollbar fading and constant thumb color. They retained the same seven layouts and native viewport dimensions, with no consistent timing advantage. On the final build, a real 81px swipe without a native scrollend returned the scrollbar to idle in 875ms. The deliberately suppressed-event trial took 876ms. Raw paired measurements and allocation counts are in `.cache/final-mobile/vectors/{mobile-performance,desktop-performance,exact-native-idle}.json`.

### Quality and browser checks

The first complete Windows pass exposed a mobile Layers navigation defect that had survived the focused journeys. The old dock-header CSS hid the property tabs after Layers opened. The revised inspector gives those tabs a persistent position with the sheet actions in portrait and a separate column on short landscape screens. Native layer scrolling, first/last item reachability, touch cancellation, reorder and history are covered at short viewport sizes. The full-pass evidence also caught desktop-only test selectors applied at tablet width and a test measuring the new contextual rail against the garment's canvas bounds. The replacement controls verify actual view switching and physical screen hit targets.

The initial complete run passed 408/416. The eight failing cases were traced as follows.

| Cases                         | Cause and correction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EN and AR compact inspector   | The removed docking header had provided a return path that existing CSS still assumed. Element, Hoodie and Layers now remain accessible in the bottom sheet. Returning to a tab restores its native scroll position.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| EN and AR contextual commands | The test used the narrower garment viewport to bound the new mobile rail. It now checks the full editor and screen, the separate physical-right position, each button's hit target, and the resulting document change from Delete.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| AR tablet fullscreen camera   | The previous test waited for a desktop-only view button at 820px. It now operates the actual cycling button and verifies the resulting garment view.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Front flank detachment        | The number of eligible test samples depended on an already downsampled fitted reference. All 220 eligible target samples matched. The frozen PNG at its known 260 × 230 placement supplies a fit-independent reference. At 1440px and DPR 2, this produced 659–698 front and 1,249–1,447 back colored probes, including 505–591 translucent samples in the back chart. All ten movement positions had zero mismatches. The receiving flank preserved all 45 independently registered cutout samples at alpha zero. The 15 neighboring opaque controls measured 251–255. Both source and receiver, semitransparency and frame-to-frame changes are checked. |
| Diagonal flank stroke         | At one interior point the native side had alpha 242. The analytic stroke drawn on the fitted backing grid predicted 243. All 88 fitted core samples satisfy the original color bound. The original absolute solid-color assertions also run at a resolved 200% editor zoom. Width, centerline, transparency and the opposing flank remain checked at both scales.                                                                                                                                                                                                                                                                                          |
| AR touch scrolling            | Twenty native fling trials delivered pointer and touch events to Upload while Chromium consumed the tap to stop momentum and emitted no click. Six matched stopped-finger trials activated it. The test now independently exercises scroll-and-select after a stopped drag, a true fling and the missing-scrollend fallback.                                                                                                                                                                                                                                                                                                                               |

With ten Layers rows, native swipes scrolled only the inspector by 105, 165 and 63px at 320 × 568, 390 × 844 and 667 × 375 respectively. All three property tabs, Expand and Close still took input after the swipe. Empty and selected states switch directly back to the corresponding hoodie or object properties.

The Windows owner-review build ID is `bfX1Y_Qvjt_EcjdBr6tGJ`. The separately compiled Ubuntu 26.04 build ID is `v8_guTPrz-OxxszpwWXq0`. Both used Node 24.22.3, npm 11.19.1, the existing lockfile and Playwright Chromium 156.0.8078.4 with two CI workers. Both quality commands passed formatting, lint, type checking, 240 unit tests in 28 files and the production build. Ubuntu Firefox 157.0 and WebKit 27.2 each completed the English and Arabic touch journeys on the final build. Native Chromium browser zoom from 80% to 200% retained the 100% fitted editor camera and direct tool hit targets at all seven measured settings.

An earlier focused production candidate passed 107/107 cases on Windows in 3m34s and 145/145 cases on Ubuntu in 5m02s. The Ubuntu set also exercised editor, guides, uploads and Studio page journeys. Both runs had zero skipped, flaky or unexpected cases. The full suite contains 416 tests across 53 files.

The full npm audit and production-only audit reported zero findings. The working tree retains its dependency manifests and lockfile. Quality #19 passed for the published base commit. The current review builds were created locally. [Published base on GitHub Actions](https://github.com/oMZ3Go/ONYX/actions/runs/46669670311)

The expanded Windows focus passed 176/176 in 6m16s. Ubuntu passed 174/176 on the first expanded run. Both remaining tests looked for the pinned mobile property tabs inside the scrolling element. After correcting that selector, the two affected return journeys and all three strengthened wrap cases passed 5/5 in 15.2s. Ubuntu then passed the complete 416/416 production regression in 15m09s, with zero skipped, flaky or unexpected cases. Windows and Ubuntu had matching normalized SHA-256 manifests across all 371 application, asset, browser-test and configuration inputs verified by the local harness (`bebc298374a4f82ab6fdbc3c76a064be2ee70998e77bcecc6c65b953b9590be9`).

## Files changed in this pass

Compared with the preserved local snapshot, this pass changed 83 files. Earlier local work is included in the working tree totals.

- `.agents/skills/onyx-mobile-ux/` — `SKILL.md`.
- `.agents/skills/onyx-ui-design/` — `SKILL.md`.
- `docs/design/` — `studio-mobile-workspace.md`, `studio-overlay-standard.md`, `ux-and-design-system.md`.
- `docs/development/` — `codex-handoff.md`.
- `docs/phase-03/` — `studio-brand-polish-progress.md`, `studio-final-mobile.md`.
- `docs/spikes/evidence/studio-final-mobile/` — `workspace-comparison.webp`.
- `e2e/` — `art-direction.spec.ts`, `design-studio-creation-inks.spec.ts`, `design-studio-creation-tools.spec.ts`, `design-studio-creative-panels.spec.ts`, `design-studio-desktop-arrangement.spec.ts`, `design-studio-editor.spec.ts`, `design-studio-final.spec.ts`, `design-studio-foundations.spec.ts`, `design-studio-guides.spec.ts`, `design-studio-inspector.spec.ts`, `design-studio-interface.spec.ts`, `design-studio-layer-density.spec.ts`, `design-studio-layers.spec.ts`, `design-studio-layout.spec.ts`, `design-studio-library.spec.ts`, `design-studio-mobile-journeys.spec.ts`, `design-studio-navigation.spec.ts`, `design-studio-overlay-motion.spec.ts`, `design-studio-overlay-toolbar.spec.ts`, `design-studio-page.spec.ts`, `design-studio-panel-layout.spec.ts`, `design-studio-refinements.spec.ts`, `design-studio-rendering.spec.ts`, `design-studio-rigid-wrap.spec.ts`, `design-studio-scrollbars.spec.ts`, `design-studio-shape-geometry.spec.ts`, `design-studio-stable-grid.spec.ts`, `design-studio-toolbar-polish.spec.ts`, `design-studio-ui-refinements.spec.ts`, `design-studio-uploads.spec.ts`, `design-studio-vectors.spec.ts`, `design-studio-workspace-refinement.spec.ts`, `design-studio-wrapped-primitives.spec.ts`, `perimeter-menu.spec.ts`, `studio-controls.ts`.
- `messages/` — `ar.json`, `en.json`.
- `src/app/[locale]/design-studio/` — `page.tsx`.
- `src/app/[locale]/` — `layout.tsx`.
- `src/components/` — `native-scroll-activity.tsx`.
- `src/modules/design-studio/` — `camera.test.ts`, `panel-layout.ts`, `studio-shell.tsx`, `studio.css`, `use-camera-navigation.ts`, `use-desktop-layout.ts`, `use-panel-preferences.ts`, `viewport.ts`.
- `src/modules/design-studio/components/` — `desktop-layout.css`, `garment-scene.tsx`, `ink-control.tsx`, `inspector-controls.css`, `inspector-layout.tsx`, `inspector.tsx`, `mobile-workspace.css`, `responsive-panel.tsx`, `shared-surfaces.css`, `studio-icon.tsx`, `studio-overlays.css`, `text-inspector.tsx`, `text-library.tsx`, `text-tools.css`, `vector-inspector.tsx`, `vector-library.tsx`, `vector-tools.css`, `workspace-chrome.css`, `workspace-tooltips.tsx`, `workspace.tsx`.
- `src/modules/design-studio/editor/` — `context-toolbar.tsx`, `editor-controls.tsx`, `layer-controls.css`, `layer-controls.tsx`.
- `src/styles/` — `refinements.css`, `scrollbars.css`.
