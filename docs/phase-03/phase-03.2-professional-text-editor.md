# Phase 03.2 — Professional Text Editor

## Rendering and editing investigation

The browser supplies Unicode shaping, bidirectional layout and font metrics. A Konva scene shape can draw the complete line with Canvas 2D, including native glyph strokes. This keeps the existing transformed artwork surface, resolution policy and seam projection available to text. Konva documents that its per-character rendering can disable kerning and ligatures. A native text area supplies caret movement, selection, paste, multiline input and composition. [Canvas text preparation and metrics](https://html.spec.whatwg.org/multipage/canvas.html#text-preparation-algorithm) · [Konva Text](https://konvajs.org/api/Konva.Text.html) · [Konva native text editing](https://konvajs.org/docs/sandbox/Editable_Text.html)

Chromium measured five strings at 48 CSS pixels using local Noto Sans Arabic and Inter. Whole-line canvas advance differed from the browser’s inline DOM width by at most 0.029 px. The lam–alef ligature measured 27.936 px with whole-line shaping and 44.784 px when measuring individual characters. The mixed Arabic, Latin and numeral line measured 512.597 px with whole-line shaping and 542.213 px with isolated characters. Arabic with diacritics and decomposed Latin accents were also included. These measurements cover these fonts and this browser. [Five shaping samples](../spikes/evidence/studio-text/native-shaping-measurements.json)

## Font sources and licensing

Seven families were selected for apparel typography. Inter and Space Grotesk provide contemporary Latin lettering, Oswald provides a condensed display face, and IBM Plex Mono provides technical lettering. Alexandria, Noto Sans Arabic and Amiri provide distinct Arabic display, sans and calligraphic serif styles.

| Family           | Included styles                      | Source                                            |
| ---------------- | ------------------------------------ | ------------------------------------------------- |
| Inter            | Upright and italic, variable 100–900 | Installed Fontsource Variable 5.3.0, upstream v20 |
| Noto Sans Arabic | Upright, variable 100–900            | Installed Fontsource Variable 5.3.0, upstream v33 |
| Space Grotesk    | Upright, variable 300–700            | Existing ONYX Latin WOFF2 and project OFL notice  |
| Alexandria       | Upright, variable 100–900            | Existing ONYX Arabic WOFF2 and project OFL notice |
| Oswald           | Upright, variable 200–700            | Fontsource Variable 5.3.0, upstream v57           |
| IBM Plex Mono    | Upright and italic, 400 and 700      | Fontsource 5.3.0, upstream v20                    |
| Amiri            | Upright and italic, 400 and 700      | Fontsource 5.3.0, upstream v30                    |

Each source contains the SIL Open Font License 1.1 and its own copyright notice. The three newly evaluated Fontsource archives matched the npm registry’s SHA-512 integrity values. The selected WOFF2 files retain their original contents. The license permits creating commercial designs with the typefaces and requires preservation of copyright and license notices when redistributing the fonts. [SIL’s OFL FAQ, sections 1.1 and 1.10](https://openfontlicense.org/ofl-faq/) · [Oswald](https://fontsource.org/fonts/oswald) · [IBM Plex Mono](https://fontsource.org/fonts/ibm-plex-mono) · [Amiri](https://fontsource.org/fonts/amiri)

The five additional font families account for 890,740 bytes across all selected subsets and styles. The existing Alexandria and Space Grotesk files add 53,636 bytes. Together these 19 WOFF2 files occupy 944,376 bytes. Inspection of each binary verified its script coverage, weight or variable range, italic angle and unrestricted embedding flag. A document identifies a family by ID, version and its manifest of hashed faces. The manifest covers the companion scripts and the selectable styles. Each download uses a local URL, checks the exact byte length and SHA-256, then registers the face with the browser. Placement and painting wait for the requested faces. The UI exposes failure and retry. [Face inspection](../spikes/evidence/studio-text/font-face-inspection.json) · [Font manifest](../../src/modules/design-studio/editor/text-faces.json) · [CSS Font Loading](https://drafts.csswg.org/css-font-loading-3/)

Requests follow the selected family, style and script. For a Latin family with Arabic text, the registered companion is Noto Sans Arabic upright or Amiri italic. Alexandria uses Inter for its Latin subset. Amiri and Noto Sans Arabic have their own Arabic and Latin subsets. Static weights load together for a requested script and style. Successfully decoded faces are reused within the page. The application handles the verified Arabic and Latin ranges. A device may supply other glyphs, including emoji, through its system fonts.

## Placement, changes and reconstruction

The Text library previews a draft without inserting an object. Add places one selected text object on the active side. Its initial frame is centered at 50% of the side width and 43% of its height, with fit limits of 60% of the width and 65% of the height. Presets initialize editable settings. The Inspector shares those settings with the renderer and offers live color preview before committing the color.

The existing v2 text record keeps the Unicode string, stable object ID, display name, language, font, size, weight, style, fill, direction, alignment, line height, transform and layer state. An optional typography record carries the layout width, letter spacing, underline, strikethrough, stroke and shadow. Optional seam wrapping uses the same source object. Older v2 text without this typography record takes its layout width from the stored frame. A document with a font identity outside the local manifest can be read, while its unresolved typeface is reported in the editor. Existing image and artwork records retain their own rendering and validation. [Document schema](../../src/modules/design-studio/editor/document.ts) · [Canonical text settings and limits](../../src/modules/design-studio/editor/text-model.ts)

Text uses the document's shared order, selection, visibility, lock, duplication and history. A committed text edit writes the content, updated dimensions and referenced font data in one history entry. An edit that is cancelled or applies the original settings leaves the revision unchanged. Undo and Redo restore the original or edited object and font manifest. A fresh-controller fixture serializes the project, clears the mounted editor and font decoder context, reconstructs the text and compares all RGBA pixels. It also opens the restored Unicode content for further editing. [Reconstruction regression](../../e2e/design-studio-reconstruction.spec.ts)

## Typography, bounds and physical transforms

The renderer measures and draws each completed line in one browser shaping operation. Auto direction uses the first letter of each paragraph for Arabic or Latin input. Left, center and right alignment use physical garment coordinates in both interfaces. Wrapping first uses word boundaries, then grapheme boundaries for individual overlong tokens. A base letter and its combining marks remain together. Latin letter spacing uses the native canvas property. Arabic-script content uses zero letter spacing to preserve connected letters.

Corner handles scale type proportionally. Horizontal edge handles change the layout width and reflow at the current type scale. A vertical edge changes the frame's available height down to the minimum required ink height. Type keeps its proportions. Changing font size in the Inspector changes the typographic metrics at the object's existing scale. Editing content or appearance preserves the object's center, rotation and mirrors. Measured ascenders, descenders and overhangs, half the glyph stroke, signed shadow displacement and blur all contribute to the bounds. An imported short frame scales its text uniformly to fit. [Layout and paint](../../src/modules/design-studio/editor/text-layout.ts) · [Transform and history commands](../../src/modules/design-studio/editor/controller.ts)

Fill, glyph stroke, shadow and decorations share the corrected artwork clipping layer. Wrapped fragments sample the same canonical text, layout and physical transform on the opposite side. Partial object opacity applies once to the complete composition. The reconstruction regression uses opacity 0.42 and verifies that overlapping strokes, shadows and glyph fill stay within the 108/255 rounding bound. Gradient, curved text, automatic case conversion and justification are deferred. Print output and physical seam registration require a separate export and calibration stage.

## Direct editing and keyboard behavior

Double-click on desktop, double-tap on a text hit, or choose Edit Text in the contextual toolbar or Inspector. On desktop the native textarea follows the selected frame, camera, rotation and mirrors. Apply and Cancel sit next to the edit box and stay within the visible viewport. A small, coarse-pointer or offscreen selection opens a readable sheet. The sheet follows changes to the mobile visual viewport and uses a minimum 16 px input. Both modes inherit the Studio theme and keep the text's own direction independent of the interface. [English desktop edit](../spikes/evidence/studio-text/native-en-desktop.png) · [Arabic compact edit](../spikes/evidence/studio-text/native-arabic-mobile-input.png)

The modal gives the textarea native caret movement, selection, clipboard actions, deletion, composing input and multiline Enter. Ctrl/Cmd+Enter applies a completed draft. Escape cancels and returns focus to the opener when it is still present. A composition in progress keeps ownership of these keys. Modal focus separates text changes from canvas shortcuts. Changing the active object or side clears a pending edit. A viewport change during an edit preserves the draft. The compact test used Chromium touch and a height reduction from 812 to 460 CSS pixels. Physical mobile keyboards, Safari/VoiceOver and other assistive technologies still need device verification. [Native editing regression](../../e2e/design-studio-native-text.spec.ts)

## Resource limits and measurements

| Editable input or cache          | Bound                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Text objects                     | 96 per side through Add or Duplicate                                                                   |
| Content                          | 2,048 UTF-16 code units and 64 explicit lines per object                                               |
| Font size and line height        | 4–512 design units and 0.7–3 times the font size                                                       |
| Layout width and measured height | 24–4,096 and at most 8,192 design units                                                                |
| Letter spacing and stroke        | −4 to +24 design units for supported text, stroke 0–24                                                 |
| Shadow                           | Blur 0–48 design units, offsets ±96, opacity 0–1                                                       |
| Layout cache                     | 96 distinct layout keys, independent of fill color                                                     |
| Translucent multipass composites | Up to 32 entries and 3 million retained pixels, up to 2 million pixels and 4,096 px per edge per entry |

A Chromium 156 fixture drew twelve visible objects on a 1,280 × 720 canvas. Sixty distinct layouts took 6.9 ms total. Repeating 1,200 cached lookups took 1.1 ms. Across 18 frames, opaque draw plus a readback took 1.0 ms at p50 and 14.0 ms at p95. The first frame with translucent grouped effects took 14.5 ms. Cached frames took 1.7 ms at p50 and 2.0 ms at p95. A further 60 text styles at 2× sampling exercised eviction. The largest offscreen surface was 166,320 pixels. Peak retained backing storage was 2,989,840 pixels, or 11,959,360 bytes at RGBA8. The maximum live count was 27 across 72 allocations. These single-machine samples measure the text fixture. The byte estimate excludes the browser's font, DOM, GPU and process memory. [Raw rendering measurements](../spikes/evidence/studio-text/typography-rendering-measurements.json) · [Reproducible fixture](../../e2e/fixtures/text-rendering-samples.ts)

The focused controller, document and font-model unit run passed 29 cases. The three native Chromium cases passed for real composition events, cancellation and history, corrupted font response and retry, mixed-script input, and touch viewport resizing. The reconstruction suite also passed fresh text serialization, grouped-opacity and memory checks and the existing artwork pixel comparisons at DPR 1 and 2. Full integrated results are recorded in the milestone progress file. [Integrated verification](studio-refinement-and-text-progress.md)

## Selection, camera and compact panel measurements

A production Chromium 156 run recorded the interval from each trusted input event to the first animation-frame callback that observed the requested DOM state. The 1,440 × 960 desktop scene contained catalog artwork and mixed Arabic/Latin text. The 390 × 844 touch-emulated scene contained selected mixed-script text. Both used DPR 1, default motion settings and a concurrent production regression process. Percentiles use the nearest rank. These timings include browser frame scheduling. They measure observed state updates, while GPU presentation and physical touchscreen latency require separate instrumentation.

| Interaction                                              | Samples |     p50 |     p95 | Maximum |
| -------------------------------------------------------- | ------: | ------: | ------: | ------: |
| Select alternate artwork and text with Enter             |      24 | 17.8 ms | 23.1 ms | 30.7 ms |
| Commit alternating 15° and 0° rotations in the Inspector |      16 |  8.5 ms | 15.3 ms | 15.3 ms |
| Move the pointer during an empty-space camera pan        |      64 |  8.9 ms | 18.3 ms | 36.3 ms |
| Open the alternating Library and Layers mobile panels    |      12 | 13.3 ms | 16.0 ms | 16.0 ms |
| Close the active mobile panel                            |      12 | 13.1 ms | 15.4 ms | 15.4 ms |

The camera traversed four round trips from its starting position to a 48 × 24 CSS-pixel offset in 6 × 3 CSS-pixel increments. At all 64 sampled positions, both the camera state and the registered garment bounding box matched the requested displacement with a maximum error of 0 CSS pixels on each axis. The selection survived the pan. Only the sixteen rotations advanced the desktop document revision, from 2 to 18. The final transforms exactly matched the starting transforms. All 24 mobile panel actions retained the selection and revision. Instrumented canvas width and height setters recorded zero writes throughout the measured selection, rotation, pan and panel operations. [Raw samples](../spikes/evidence/studio-text/selection-pan-panel-measurements.json)

To reproduce, start a production instance, point `ONYX_STUDIO_URL` to its origin, and run `node docs/spikes/evidence/studio-text/measure-selection-pan-panels.mjs` from the repository root. Set `PLAYWRIGHT_BROWSERS_PATH` to the Chromium installation directory used by the project if needed. An optional output filename writes the sample JSON. [Measurement script](../spikes/evidence/studio-text/measure-selection-pan-panels.mjs)
