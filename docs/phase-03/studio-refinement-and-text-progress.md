# Studio clipping, interaction refinements and professional text

## Review status — 26 November 2026

All 13 Studio refinements and the authorized Professional Text Editor are ready for local review. The final production run passed all 285 Chromium cases, retaining all 254 earlier file-and-title pairs. All 209 unit cases passed. See the [complete results and file inventory](../spikes/evidence/studio-text/verification.json).

Branch `feat/design-studio-editor`, HEAD `f5a1f373cac0262d9dabc8eccd2ca9532848f47a`. The incoming tree had 43 tracked modifications, 107 untracked files and an empty index. The previous report recorded 197 unit cases and 254 production Chromium cases. No active Studio or test runner was found at the start. The incoming build on port 3110 supplied the visual comparison. Development checks used port 3002. A content-hash inventory of the incoming source is available under ignored `.cache/text-task-incoming.json`.

| Group | Scope                                                                                                                                | Status                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| A     | Clip pipeline, 6 vertical visibility, 12 front hood interior                                                                         | Verified in pixel tests   |
| B     | 2 empty-space pan, 3 separate magnet, 4 smart center guides                                                                          | Verified in focused tests |
| C     | 1 image preview, 5 fullscreen/tooltips, 7 density, 8 light outline, 9 checkboxes, 10 Layers panel, 11 view selector, 13 narrow cards | Verified in UI tests      |
| D     | Native shaping experiments, canonical text and licensed fonts                                                                        | Verified                  |
| E     | Text library, typography Inspector, direct editing, transformations, history and wrapped rendering                                   | Verified in text tests    |
| F     | Integrated production checks, original and font hashes, performance and screenshots                                                  | Verified                  |

The clipping gate was met before production text integration. Physical print registration, durable saving and production export remain outside the authorized scope.

## Review index

| Refinement                 | Implementation and review evidence                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Inspect an image        | Open a catalog original or a local upload in the preview, then explicitly add it to the selected side.                                           |
| 2. Pan from empty space    | Select mode moves the camera after the pointer threshold on unoccupied fabric or workspace. A tap keeps its selection behavior.                  |
| 3. Grid magnet             | Its own toolbar control toggles grid snapping without changing grid visibility or document history.                                              |
| 4. Smart center            | Garment-registered guides resolve each axis independently, retain the snap through small pointer movements and support Alt bypass.               |
| 5. Fullscreen and tooltips | Fit and Fullscreen share the camera group. Focus and hover reveal localized action names and applicable shortcuts.                               |
| 6. Vertical pan            | The unmasked artwork plane now covers the visible workspace above and below the garment viewport.                                                |
| 7. Adaptive density        | Shared spacing and sizing reduce scroll in Properties, Library, Upload and Arrange while retaining touch targets.                                |
| 8. Outline on light        | The stronger blue-green edge uses the existing registered silhouette. The light-mode edge contrast measurement is below.                         |
| 9. Checkboxes              | Native checkbox controls share selected, mixed, disabled, keyboard-focus and forced-colors treatments.                                           |
| 10. Mobile Layers          | The list background reaches the final row and the inspector provides native scrolling in all five dock positions.                                |
| 11. Front, Back and Both   | A segmented selector shows the active view with garment-specific icons in both languages.                                                        |
| 12. Front hood             | The decoration mask excludes the recessed opening. Exterior lips and the chest keep their identity, and clipped-away ink releases pointer input. |
| 13. Narrow Library         | A 260 px desktop column retains complete thumbnail backgrounds, proportional images, names and an accessible placement workflow.                 |

The same document and history support editable text, catalog artwork and local images. Implementation decisions and limits for shaping, font loading, effects, wrapping and reconstruction are in the [Professional Text Editor report](phase-03.2-professional-text-editor.md). The independent sample coordinates and comparisons are in the [decoration surface report](../spikes/hoodie-decoration-surface.md).

### Initial implementation checkpoints

Group A's final compositor passed the critical gate on the registered two-sided decoration masks. In the incoming build, Front native (887, 92) captured an artwork hit and rendered magenta inside the hood. The corrected pixel matches the garment and passes empty-space pointer input through. At native (887, 310), solid exterior artwork retains its exact RGB. The images retain continuous coverage on the outer silhouette and an explicit Front collar exclusion. [200% hood close-up](../spikes/evidence/studio-text/front-hood-surface.webp)

The previous unmasked bitmap covered only y=156–708 in a 900-pixel workspace. Expanded artwork now covers the full visible Studio frame while retaining the bounded backing store. The clipping setting keeps the same allocation, sampling grid and compositor pass for each object. In five Front, Back and Both pan scenarios, all 16,820 raw reference samples retained their full RGBA, including pixels behind panels. All 8,199 unobscured samples beyond the old central boundary matched the clipped reference. [Responsive and pixel measurements](../spikes/evidence/studio-text/decoration-surface.json)

Independent final screenshot checks covered overlapping catalog and uploaded graphics at DPR 1–3, as well as shaped text, strokes, shadows and wrapped fragments. All 312,337 sampled solid image-interior pixels matched the unmasked result exactly. The text case added 7,790 exact interior samples, 758 exterior samples and 1,274 inner-hood samples. Independent native flank coordinates verified the fill, stroke and shadow of a linked text object. [Registered images and text](../spikes/evidence/studio-text/composited-text-and-texture.webp), [implementation, limitations and reference methods](../spikes/hoodie-decoration-surface.md)

- A reproduced on the incoming build. Front native (887, 92) showed solid pink (239, 41, 169) inside the opening and intercepted artwork clicks. With Clip off, the downward-panned garment reached screen y=722 while the artwork canvas ended at 708. The inverse loss occurred above y=156. Both original photos use alpha 253 across much of the fabric.
- B implemented. A single Select pointer on empty space acquires pan after 4 CSS pixels (6 on touch). A click keeps existing selection semantics. Pinch, explicit Hand and temporary Space navigation retain immediate ownership. A second touch takes over any active artwork drag. The grid magnet and Smart Alignment use a separate toolbar group. Garment center has priority over grid on each axis at 5 CSS pixels, retaining the selected line to 8 pixels. Alt bypasses both. No preference change enters history.
- Smart Alignment uses native alpha extent at threshold 128 (front rows 6–879 inclusive, back 10–873) and the central torso cross-section at row 560. Registered centers are (887,443) front and (887,442) back. The resolver and Inspector share these points. A snapped drag and the floating Center command translate the combined selection. The Inspector aligns each selected object’s center to the registered axis. Unsupported registrations use their document center.
- B tests: 38/38 grid and controller unit cases (696 ms), and 2/2 new English/Arabic desktop Chromium tests (8.7 s). The latter cover diagonal pan, click to deselect, retained selection on drag, garment-registered guides, cancellation, Undo/Redo and history isolation. Responsive controls and touch still require integration verification.
- C reproduced with screenshots. The incoming 260 px Library column painted a 204.6 px thumbnail backing in a 216 px region. The mobile Layers background ended at 288 px with 599 px of content.
- During the Group D investigation, Chromium at 48 px measured Arabic lam-alef as 27.936 px using one shaped Canvas run and 27.938 px in the DOM. Summed separate characters yielded 44.784 px. This informed the choice of whole-line shaping for the seven local OFL families.

### Integration checkpoint

- A compared the corrected final-composite screenshots at DPR 1, 2 and 3. The front opening returned the original hoodie RGB (13,13,14) and released its object hit. Exterior ink kept its complete RGB (241,41,170), including the torso sample at screen y=722 after panning. Across the classified interior samples, all 312,337 artwork pixels matched the unmasked composite. The matrix includes rotation, both mirror operations, independent stretch, JPEG, WebP, checkerboard and transparency. The same isolated compositing pass is used for both Clip states to keep high-frequency source sampling registered.
- B finished its new three-case desktop/touch run in 10.7 seconds. Touch input on unoccupied fabric distinguishes tap jitter, diagonal one-finger pan, pinch takeover and cancellation. Camera interaction retains selection and document revision.
- C uses a native image-preview dialog and explicit placement. The 260 px panel shows four cards in 271 px (previously 731 px). The 375 px Layers background reaches its approximately 603 px content. The Fit and Fullscreen group shares a single row, including at 320 px.
- D introduced additive v2 text typography and a locally verified font manifest. Dedicated report: [Professional Text Editor](phase-03.2-professional-text-editor.md).
- E integrated explicit text placement and live font previews, typography presets, localized Inspector controls, a five-swatch palette, physical transforms, layers, linked wrapping and direct editing. The native color picker and HEX field share a transient fill preview. A swatch commits immediately. Enter or leaving the HEX field commits a valid value, and leaving the native picker commits its value. The three-case Chromium integration run passed in 15.9 seconds, including Arabic and English, mixed scripts, both sides, history and snapping.
- Current targeted commands: `npm.cmd test -- src/modules/design-studio/grid.test.ts src/modules/design-studio/editor/controller.test.ts`, and `node scripts/run-playwright.mjs test e2e/design-studio-smart-alignment.spec.ts e2e/design-studio-text-properties.spec.ts` (separate development runs). Additional rendering and native-editor tests are in progress.

### Production visual review

Six viewport samples (1440, 1150, 820, 390, 375 and 320 CSS pixels) showed zero page-level horizontal overflow. The visual review led to a theme-aware native editor, edit actions anchored next to the selected text, an earlier Add action and collapsible script filters. The same six viewport samples were captured again on the final production build.

### Group C — previews, workspace controls and panel geometry

The image preview opens the catalog original or the upload repository’s existing original object URL. It presents the file name, pixel dimensions and a checkerboard for transparency. Uploads also show format and file size. Visual review of the white Dragon artwork led to two close midtone grays for the transparency checks. Production pixel samples measure 1.18–1.19:1 between adjacent checks, 3.89–5.05:1 for white ink against the checks and 4.16–5.40:1 for black ink. Only Add to design places an object on the active side. The modal is bounded on desktop and nearly fills a narrow screen. Its close control takes focus, Escape returns to the opener, and the mobile sheet remains open. Keyboard, pointer and touch share the native dialog. [Modal dialog interaction](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

Fit and Fullscreen sit together in the camera controls. At phone widths the zoom percentage doubles as Fit. Select and Hand share the editing group. The grid magnet and Smart Alignment have their own group. One localized tooltip serves the view selector, camera, workspace actions and contextual toolbar. It appears on hover or keyboard focus, stays inside the viewport and dismisses on touch, scroll or Escape. Keyboard shortcuts appear for commands that implement them. [Tooltip interaction](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/)

A dedicated segmented view selector preserves a fixed location for Front, Back and Both. A single combined utility bar put these frequent choices inside the narrow screen’s horizontal scroll area. A floating selector in the usual editing view covered artwork near the top of the working area. The implemented selector sits at the leading desktop edge and directly below the garment on compact screens. Fullscreen uses the floating placement to retain its full-height canvas. The front icon shows drawstrings and a pocket, the rear icon shows the hood and yoke, and Both uses overlapping garments. Accessible names retain the full view descriptions.

A pinned floating Library originally used the entire layout as its drag area. At 390 × 844 it covered the Front button, which sent the tap to the Typography category. In portrait the sheet now measures its travel against the garment stage. Compact height scales with that stage, allowing room for its header, tool tabs and one 44 px row of scrollable content. Medium and Expanded offer successively larger native scrolling areas. Existing position preferences retain their normalized values. At 320 × 568 the former 172 px compact sheet left 18 of 81 garment sample points reachable. The 148 px compact sheet exposes 45 points at the new default and 36 with the prior saved vertical position. At 390 and 768 px wide, the default exposes 63 and 71 points respectively. [Arabic pinned Library at 390 × 844](../spikes/evidence/text-refinement/floating-pinned-rtl.webp)

On short landscape screens, Floating uses the generous horizontal space. The palette moves vertically within its own column, and pointer or keyboard movement can select either physical edge. The untouched center preference starts on the locale's reading edge. The opposite column keeps the garment, three view choices and camera controls accessible. At 844 × 390 the compact, medium and expanded palette heights measure 172, 211 and 250 px, with all 81 garment samples accessible. The English and Arabic regressions cover all five dock choices, pin persistence, resize presets, native scrolling, fullscreen restoration and actual button hit targets. [Expanded Arabic floating palette at 844 × 390](../spikes/evidence/text-refinement/floating-landscape-rtl.webp)

Production measurements for a newly pinned Library are below. The 81 sample points lie inside the displayed garment image. A point counts when the browser resolves it to the image itself. Clearance measures the vertical gap in portrait and the horizontal gap in landscape. [Full geometry and hit samples](../spikes/evidence/text-refinement/ui-geometry.json)

| Viewport   | Compact / medium / expanded height | Garment points reachable at compact | Clearance to view controls |
| ---------- | ---------------------------------- | ----------------------------------: | -------------------------: |
| 320 × 568  | 148 / 211 / 275 px                 |                            45 of 81 |                   20.66 px |
| 390 × 844  | 228 / 337 / 446 px                 |                            63 of 81 |                   30.47 px |
| 768 × 1024 | 228 / 367 / 506 px                 |                            71 of 81 |                   39.25 px |
| 700 × 390  | 172 / 211 / 250 px                 |                            81 of 81 |                      16 px |
| 844 × 390  | 172 / 211 / 250 px                 |                            81 of 81 |                      16 px |

The shared padding, spacing, control-height and thumbnail tokens apply to the catalog, uploads, text tools, Properties, Layers, garment settings and arrangement dialog. The narrow desktop layout fixes the width of the thumbnail background to the card’s available width, while the artwork keeps its aspect ratio. At the 260 px Library minimum, its measured 216 px region previously contained only 204.6 px of background. Two compact cards per row now show all four current references without the one-card column’s excess scroll. At 1440 × 900, the English measurements were as follows.

| Measured content                                    |   Before |    After |
| --------------------------------------------------- | -------: | -------: |
| Four-card grid, minimum Library width               | 730.9 px | 271.3 px |
| Selected Properties scroll content                  |  1049 px |   947 px |
| Upload drop area                                    | 225.5 px | 182.1 px |
| Arrange workspace dialog                            |   423 px |   376 px |
| Workspace viewport height during these measurements |   552 px |   552 px |

Native checkboxes were present in the hoodie outline, seam wrapping and layer selection. The text Inspector adds two native checkboxes for stroke and shadow. All five now inherit the Studio brand style, focus ring, checkmark, mixed state and disabled treatment. Labels retain native Space activation. Forced colors use the platform checkbox and reduced motion removes its transition. Existing pressed toolbar buttons and the landing page keep their original behavior. [Checkbox interaction](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/)

At 375 × 812 with eight layers, flex shrink reduced the mobile Layers surface to 287.9 px while the list needed 599 px. The inspector owned the native scroll, so the list continued painting below its rounded container. The Layers surface now follows intrinsic content height (603 px, with 601 px of content). The same 374 px inspector viewport scrolls to the last row and footer. English and Arabic tests exercise empty, single, wrapped, uploaded, text, selected, hidden and locked rows across all five docks.

The optional light outline uses a 2 px blue-green stroke, with the registered SVG path and zoom compensation retained. A pixel comparison switched only the outline on/off around both garments against the real workspace. The 75th percentile contrast of changed edge pixels increased from 2.15:1 to 3.35:1 on light. Dark remained approximately 7.6:1 with its original 1.35 px stroke. Antialiased pixels with an absolute relative-luminance change of 0.05 or less were excluded. The artwork-only rendering path omits this presentation overlay.

Ten new Group C browser cases passed in production. Focused development verification also passed the three existing phone regressions. Tests compare a transparent upload’s SHA-256 and sampled alpha to its original, verify zero extra object URLs during repeat previews, check source pixels and explicit placement, exercise forced colors and compare actual outline composites. The native Layers tests scroll mixed objects in all five docks. [Focused regression coverage](../../e2e/design-studio-ui-refinements.spec.ts) · [Visual comparisons and measurements](../spikes/evidence/text-refinement/)

### Groups D and E — native editing, licensed fonts and rendering

The seven curated local families contain 19 WOFF2 faces totaling 944,376 bytes. Each family has a retained OFL notice. The font registry verifies each required face against its manifest before it is available for measurement or placement. A fresh controller reconstructed the complete shaped, rotated and mirrored text from v2 JSON, produced the same raw RGBA digest, and accepted a new native Unicode edit. Translucent fill, stroke and shadow stayed within the 108/255 alpha bound for a 42% opaque object.

The 29 focused model, controller and document unit tests passed. Browser cases exercised desktop double-click, composition, one-step undo/redo, cancellation, a rejected font followed by retry, and an Arabic mobile draft across a keyboard-sized viewport reduction. A twelve-object canvas fixture measured 6.9 ms for 60 distinct layouts, 1.1 ms for 1,200 cached lookups and 2.0 ms p95 for cached translucent frames. Peak retained text-composite backing was 11,959,360 RGBA bytes. Device and screen-reader coverage, the benchmark conditions and font selection behavior are recorded in the dedicated report. [Professional text editor and measurements](phase-03.2-professional-text-editor.md)

## Integrated review

The first focused production candidate passed 53 of 54 cases. Its wrapped-source test pressed the object's numeric center at Back (588, 793), which the corrected mask identifies as outside the garment. A pointer inspection confirmed the garment received the press and panned in Select. The test now checks the pointer target on the visible torso before asserting the original snap accuracy, linked-source identity and history. A separate 26-case legacy run caught both language versions of Inspector center alignment. The Inspector now aligns each selected center to the registered axis in one command. The floating Center action and Smart drag preserve offsets within a group. A controller regression covers both the Inspector coordinates and Undo. These findings are included separately from final acceptance results.

Six reviewed viewports covered 1440 × 960, 1150 × 820, 820 × 1024, 390 × 844, 375 × 820 and 320 × 730. None exceeded its page width. The desktop edit field follows the transformed selection, and the compact sheet keeps native text legible while preserving the garment context. The selected script and current side are visible before placement. [Desktop library](../spikes/evidence/studio-text/text-library-desktop.webp) · [Mixed typography in light mode](../spikes/evidence/studio-text/mixed-text-light.webp) · [Tablet native editing](../spikes/evidence/studio-text/text-edit-tablet.webp) · [Mobile native editing](../spikes/evidence/studio-text/text-edit-mobile-light.webp) · [320 px library](../spikes/evidence/studio-text/text-library-phone.webp)

An integrated production sample toggled Clip 40 times with selected mixed-script text. It recorded zero backing dimension writes and zero document changes. The 1440 px and 390 px runs had median click-to-next-frame intervals of 17.3 and 17.0 ms and 95th percentiles of 20.1 and 18.1 ms respectively. This interval includes display scheduling. Twelve native replacements and Apply actions took 1.27 and 1.18 s through Playwright, and each created one revision. The page's collected JS heap rose by about 1.60 MiB and 1.01 MiB while retaining the twelve undo entries. The two scripts required 214,216 encoded Studio-font bytes. Opening the Studio before browsing Text requested zero Studio font resources. [Interaction measurements](../spikes/evidence/studio-text/interaction-measurements.json)

The four catalog art PNGs, both hoodie originals, and all 19 shipped font faces matched their recorded SHA-256 and byte lengths. PNG, JPEG and WebP upload tests compare the browser's retained source bytes with the input. Physical print placement requires supplier calibration. The registered mockups support a two-dimensional design preview. The previously documented Picomatch dependency risk remains open. [Clipping investigation and independent pixel comparisons](../spikes/hoodie-decoration-surface.md) · [Security review](security-review.md)

### Real-device review

1. On iOS Safari and Android Chrome, enter mixed Arabic and English with the device keyboard. Use composition, selection, paste, Apply and Cancel in portrait and landscape, then Undo the accepted change.
2. Pinch and pan while overlapping wrapped text and a transparent upload cross the front neckline and flank. Check Fit, all docking positions, switching sides and resuming after backgrounding. Repeat on a lower-memory device.
3. With VoiceOver or TalkBack, navigate the font selector, layer toggles, text editor and dialog focus return. Review bidi punctuation and diacritics with an Arabic reader and test a physical pen separately.

Automated hardware coverage is desktop Chromium and its touch emulation. Physical handsets, hardware IMEs, pen, real GPU/memory pressure, Safari/Firefox and assistive-technology walkthroughs remain unverified. Shapes, durable project slots, cloud uploads and production print/export remain deferred.

### Regression gate

The reviewed build passed formatting, ESLint, TypeScript, 209 unit cases in 24 files (1.13 s) and Next.js production compilation. Reconstructed data with an unavailable face or excessive text height leaves sibling graphics intact and keeps the affected layer available for correction. The production run now checks the focused browser cases before starting the complete suite.

The first integrated production candidate passed 64 focused cases. The complete suite exposed repeated artwork bitmap allocations when dragging a desktop column divider. Across 16 moves, the compact scene wrote 64 backing dimensions including release. The corrected scene follows the garment continuously in CSS and samples at its settled resolution after release. Three repeated compact drags recorded zero live writes, one width/height update on release and exact garment registration at all 48 samples. The full-width bitmap recorded zero writes all the way through release. Twelve focused development cases covering resize, clipping and image quality passed after the correction. [Column resize measurements](../spikes/evidence/studio-text/column-resize-backing.json)

The initial full production run finished with 278 passes and five failures in 834.35 s. One exposed the column issue above. Two localized camera assertions described the prior Select-mode behavior. They now verify both the exact empty-space pan and the cumulative Space-assisted displacement, alongside unchanged history. Two localized keyboard tests exposed a floating Library physically covering the view selector. The floating position now uses the garment stage’s layout bounds as its travel area. A targeted check of the corrected UI measured 34, 67 and 82 CSS pixels of clearance from the default floating sheet to the selector at widths of 320, 390 and 768 pixels. The acceptance run repeats the quality gate, focused browser tests and full production suite on the corrected source.

### Mobile regression follow-up

The stage-bounded floating-panel build passed `npm.cmd run check` in 30.828 s, including 209 unit tests in 24 files (1.02 s). Its 65 focused production cases passed in 199.987 s with zero failures, retries, flaky cases, skips or global errors. The broader run exposed a separate 320 × 568 garment visibility regression in both languages. The view row was reachable, but the compact floating sheet covered too much of the hoodie. The superseded run was stopped after 134 completed passes and those two failures. Its partial result is excluded from final acceptance.

At 320 × 568, reducing the floating compact height from 172 to 148 px leaves a 45 px scrollable content row below the panel header and tabs. Direct probes exposed 45 of the 81 sampled garment positions with the new default, and 36 with the previous saved position (18 before correction). Compact, medium and expanded measured 148, 211 and 275 px respectively. In short landscape the floating panel and controls occupy separate columns. All 81 sampled garment points and the camera controls were reachable with the panel on either side.

During development, a live source edit triggered a React hook-signature warning in one run (9 passes, 1 failure). A second run encountered a Next.js JSON parse error on its first route compilation (2 passes, 1 failure). With the final source and a fresh development server, the complete English and Arabic five-dock cases both passed in 113.077 s, with zero retries, flaky cases or skips.

### Final production acceptance

`npm.cmd run check` passed in 33.179 s, including formatting, zero ESLint warnings, TypeScript, 209 unit cases in 24 files (1.11 s) and the Next.js 16.4.6 production build. The final focused Chromium run passed its 40 cases in 105.438 s with zero failures, retries, flaky cases, skips or global errors. The focus included the final image and text composites, reconstructed documents, typography, camera, column resizing, both languages’ original five-dock tests and all five floating-panel viewports.

The full production suite passed 285 of 285 cases in 792.787 s across 39 files, with zero failures, retries, flaky cases, skips or global errors. Comparing the earlier accepted report with the final report by file and complete test title accounted for all 254 previous cases across 34 files and 31 additional cases. Both commands exited successfully. [Counts by test file and integrity checks](../spikes/evidence/studio-text/verification.json)

The browser commands used the production Playwright configuration and two workers. Both reports used the list and JSON reporters.

```powershell
$selection = 'design-studio-(decoration-surface|smart-alignment|native-text|text-properties|ui-refinements|reconstruction)\.spec|five mobile docks preserve|scoped selection and reduced-motion|resizing a column|camera zooms beyond fit|short landscape|short-landscape'
node scripts/run-playwright.mjs test --grep $selection --workers=2 --reporter=list,json
node scripts/run-playwright.mjs test --workers=2 --reporter=list,json
```

### Local handoff

Git reports 44 modified tracked files, 193 untracked files and an empty index. Relative to the incoming content-hash inventory, 44 existing files changed and 86 files were added. All 414 incoming files remain present. The machine-readable inventory lists every changed and added path, including localized copy, application code, tests, font notices, images and evidence. The package manifest and lockfile match their incoming versions. The additive text properties retain schema version 2 and read older v2 documents without a migration. [File inventory and asset hashes](../spikes/evidence/studio-text/verification.json)

The next review is hands-on editing on physical devices using the steps above. The entire change set is local and uncommitted.
