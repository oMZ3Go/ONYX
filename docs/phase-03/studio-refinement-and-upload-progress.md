# Studio refinement and user image upload

**Ready for local review.** All eleven Studio refinements and local image import passed the production gates. The final run passed 197 unit tests, 64 focused Chromium cases and all 254 regression cases. [Final review and limitations](#final-review) · [File inventory, test outcomes and original hashes](../spikes/evidence/studio-refinement/verification.json)

## Recovery

Work began on `feat/design-studio-editor` at `f5a1f373cac0262d9dabc8eccd2ca9532848f47a`. The incoming working tree contained 32 tracked modifications and 65 untracked files. Everything was unstaged. No active test process or Studio server was found on entry. The previous local verification recorded 165 unit tests, 88 focused browser cases and 228 full browser cases. These counts describe the incoming implementation.

The incoming production build served as the comparison on port 3110. Focused development checks used port 3002, and production browser verification used port 3103. Intermediate test logs remain in ignored `.cache/`.

| Group | Requirements                                                                                 | Status   |
| ----- | -------------------------------------------------------------------------------------------- | -------- |
| A     | 1 selection motion, 4 pan jitter, 5 magnetic grid                                            | Verified |
| B     | 3 all-direction wrap, 6 wrap indicators and toolbar, 7 outline                               | Verified |
| C     | 2 collapsible library, 8 arrange motion, 9 single centered trigger, 11 responsive categories | Verified |
| D     | 10 mobile workspace, docking and touch access                                                | Verified |
| E     | Client-side import, source ownership, original resolution, editing and history               | Verified |
| F     | Integrated checks, browser regression, visual comparison and reports                         | Verified |

### Group E checkpoint

The [image import report](phase-03.2-user-image-upload.md) records the chosen formats, rights, allocation budgets, alternative 24 MP budget, orientation policy, ownership, cancellation, removal and session lifetime. No document migration or new dependency was necessary. File-picker selection and desktop drop populate a session collection. Adding a card constructs a canonical image on the identified side. Front, Back and Both share the catalog renderer, transforms, snapping, wrapping, Inspector, Layers and history.

Changed files for this group include both dictionaries, the library integration, `components/upload-library.{tsx,css}`, `editor/upload-{policy,repository}.ts`, their tests, the controller, decoder, use-editor, editor-surface, editor-controls, layer-controls, `e2e/design-studio-uploads.spec.ts` and the editor integration documentation. The incoming local changes remain present.

Focused development checks passed 21/21 upload units and 5/5 browser cases (18.0 s). These exercised real transparent PNG, oriented JPEG and static WebP, individual rejection, duplicate recognition, explicit placement, resize and stretch, snap, layers, locking, visibility, wrap pixels, exact bitmap restoration, mobile Arabic, refresh and resource retention. The first mobile navigation check tried to use a launcher outside the open Layers sheet. It now uses the visible Close control first. Original byte lengths and SHA-256 values matched for all four manifest artworks and both registered hoodie PNGs. Production integrated verification and review screenshots are next.

## Group C · Library and workspace arrangement

Artwork, Upload, Text, Shapes and Saved share a nullable active section. Pressing an expanded header with a pointer, Enter or Space collapses it. The inactive regions are inert and excluded from the accessibility tree. The section lives in workspace state, so changing it preserves the project, selection, history, asset collection and garment camera. The existing explicit artwork Add and Inspect actions are unchanged. [WAI accordion pattern](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/)

The three existing category filters keep their complete localized labels and icons. Their content container switches from a horizontal row to three stacked buttons at 319 CSS pixels of available content width. Columns can be resized independently of window width. The same buttons retain focus, selection and keyboard order across the switch, including vertical arrows and reading-direction horizontal arrows.

The old desktop arrangement controls were duplicated at the panel headers. A single control beside Back to Home now opens the desktop arrangement dialog or the mobile dock settings. Desktop centers the combined group. Phones use accessible icon buttons to leave room for the title, appearance and language. Desktop entry and exit use one reversible opacity/transform animation and the existing motion tokens. The dialog keeps native keyboard containment, Escape, backdrop dismissal and focus restoration. Reduced motion skips the animation.

## Group D · Mobile interaction choices

The original phone toolbar offered Library, Text, Upload and Properties. Opening Layers required the Properties sheet first, and Undo and Redo disappeared on small phones. The separate Return to Tool Rail footer also consumed 44 pixels of preview height on a 375 × 812 phone when a narrow side panel was expanded. The previous production build supplied the baseline measurements.

The retained nonmodal sheet keeps the garment visible during tool use. A fullscreen tool browser would have hidden it, while an always-expanded property panel would have reduced its working area. Four labeled thumb destinations provide Library, Upload, Properties and Layers in one tap. Text remains in the Library. A scrollable strip containing every utility would require searching for destinations offscreen. The sheet keeps three tool destinations, Pin, Move and Close in the same fixed header. Tapping the selected side destination returns to the slim rail, and Close returns to the full preview. Procreate Pocket also uses progressive disclosure to preserve painting space on a phone. [Procreate Pocket interface](https://help.procreate.com/pocket/handbook/5.0/interface-gestures/interface)

History uses the existing Undo and Redo commands beside the garment views. The single Arrange control provides one-tap docking and sizing alternatives to dragging. Native panel scrolling and the original five docking modes, Pin, floating positioning and separate desktop preferences are retained. Essential new navigation, arrangement and history targets are at least 44 CSS pixels in the tested layouts. [W3C dragging movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html), [W3C enhanced target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)

For short landscape phones, the closed workspace places the four destinations and camera tools side by side and condenses the workflow footer. In the 844 × 390 development comparison this increased the closed preview height from 31 to 142 CSS pixels. Arabic titles can wrap at narrow widths without covering Home or Arrange. The two main panel bodies stay mounted as the sheet changes tools. The browser checks use Chromium touch emulation. Physical iOS and Android devices were unavailable.

### Focused browser evidence for Groups C and D

All eight new browser cases passed in English and Arabic. The viewport matrix covers 320, 360, 375, 390, 430, 820 and 1024 CSS pixels wide and 844 × 390 landscape at DPR 2. Each measurement recorded zero document overflow, a minimum header gap of 2 pixels or more and targets of at least 44 × 44 for the new launchers, history and top-bar group. The actual 200 ms arrangement animation used opacity and transform. The reduced-motion case had no element animation. [Viewport and category measurements](../spikes/evidence/studio-refinement/workspace-browser-matrix.json), [desktop dialog](../spikes/evidence/studio-refinement/desktop-en-arrange.webp), [narrow filters](../spikes/evidence/studio-refinement/library-en-narrow.webp), [wide filters](../spikes/evidence/studio-refinement/library-en-wide.webp)

At 375 × 812, the four new destinations take 4 additional pixels in the closed preview. The expanded left library gains 44 pixels, from 309.77 to 353.77. A 390-pixel Arabic workflow imported a PNG, closed and reopened Upload, explicitly placed the image, opened Layers and used touch Undo and Redo. During a separate DPR 2 browser profile with the selected upload present, 16 accordion toggles retained the same sheet and 572 × 286 canvas, with zero backing-size writes and zero additional image decodes. The browser recorded 9.9 ms of layout across those toggles in the development run. [Measurements](../spikes/evidence/studio-refinement/mobile-workspace-measurements.json), [side panel before](../spikes/evidence/studio-refinement/phone-en-375-side-before.webp), [side panel after](../spikes/evidence/studio-refinement/phone-en-375-side-after.webp)

The English phone screenshots show the dark theme. The Arabic upload and short-landscape captures show the light theme. The browser checks also exercised the original five-dock, pin, cancellation, size, width, close, focus-restoration, camera and panel-motion assertions in both directions. [Phone preview](../spikes/evidence/studio-refinement/phone-en-375-preview.webp), [Arabic upload](../spikes/evidence/studio-refinement/phone-ar-390-upload.webp), [short landscape](../spikes/evidence/studio-refinement/phone-ar-844-landscape.webp)

The Studio route requests content viewport resizing for on-screen keyboards in supporting browsers. In Arabic at 390 × 844, the focused Properties input originally extended to y=647. A 304-pixel keyboard area would cover that field if the content viewport kept its original height. In a 390 × 540 emulated content viewport the input remained focused, its value stayed intact, and its bottom edge moved to y=397. Browser page zoom reached 150% and restored the original 390-pixel visual width. [Focus and zoom measurements](../spikes/evidence/studio-refinement/focus-and-browser-zoom.json), [Chrome viewport behavior](https://developer.chrome.com/blog/viewport-resize-behavior)

## Group A · Selection, camera and grid

In the previous production build, the unmasked artwork trailed the garment by 8 CSS pixels on 14 of 49 sampled frames during a horizontal pan. Konva scheduled its new paint origin one frame after React positioned the garment and its viewport-sized canvas. The pointer handler also discarded the final release coordinate. A 125-pixel pan ending 13 pixels beyond its last move stopped at 112 pixels. The canvas kept its backing dimensions throughout, ruling out bitmap allocation as the cause in this trace.

Camera drags and pinches now derive from the pointer positions and camera captured at gesture start. A single animation-frame callback updates the Workspace preview, and release commits the actual final sample to the shell. A transition from two fingers to one captures a new basis for the remaining finger. Clipped artwork moves with its garment as a composited scene. Unmasked artwork draws its new origin in a layout effect before the changed garment position is painted. The same path now ends at 125 pixels, with zero measured drift or backing-store dimension writes. [Camera measurements](../spikes/evidence/studio-refinement/camera-registration.json)

Selection uses a 130-ms outline reveal, 125-ms marker fade with a 15-ms onset, and a 155-ms toolbar fade. Only the toolbar background and glyphs travel two pixels. Grip centers and button hit targets are functional from the first frame. Selection changes replace the controls immediately. Reduced motion uses the final presentation. Repeated updates to a selected object keep the current controls mounted. [Arabic light selection](../spikes/evidence/studio-refinement/selection-ar.png)

The grid is fixed to the center of the visible interaction viewport. Its 32-pixel base spacing scales with zoom and doubles or halves to keep adjacent lines between 20 and 40 CSS pixels. Each artwork gesture converts those visible lines into its garment’s document coordinates. A single artwork or group snaps its center independently on each moving axis. A line captures within 5 screen pixels and releases beyond 8, with a short crosshair on the acquired axis. Camera panning stays continuous and aligns on release within 5 pixels of a line. Pinch zoom and numeric inputs retain their precision. Alt bypasses snapping for a drag. The magnet remains an accessible toggle for touch. [English dark magnetic alignment](../spikes/evidence/studio-refinement/drag-snap-en.png)

Grid, Snap and Outline use a versioned workspace preference. All default to off. Hiding the grid preserves the magnet preference and suspends alignment. The shared hook supports cross-tab updates and a memory fallback when storage is unavailable. Only the completed artwork move enters document history. At 320, 375 and 430 CSS pixels the magnet and Grid shared a row, the magnet retained a 44 × 44 hit target and the preview height did not change.

All 16 focused unit cases passed. They cover grid registration, magnetic thresholds, workspace preference parsing, captured pinch and pan geometry, and camera limits. All 11 focused development browser cases passed without retries or skips. They cover rapid selection switching, cancellation, Undo/Redo, modifier bypass, Front, Back and Both registration, a linked wrapped artwork, release-only camera snapping, wheel, pinch and native Chromium touch events. Evidence and per-frame samples can be regenerated with `e2e/design-studio-guides.spec.ts`. Physical mobile devices and trackpad hardware were unavailable.

## Group B · Four-direction artwork wrapping and garment outlines

The previous production build transferred zero colored pixels from the hood or hem in the asymmetric fixture. Its only registered area was a 200-pixel lower flank band, with 128 pixels of outward reach. On the same Back-side positions the updated preview transferred 684 red and 690 green backing pixels across the hood, and 436 blue and 428 gold across the hem. Three quadrants now reached the opposite face at the lower corner. [Before and after measurements](../spikes/evidence/studio-refinement/edge-wrap.json)

The new registration follows the two original alpha silhouettes, including separate sleeve runs. It reserves source and destination regions in a deterministic order and caps each route at the available surface. The four directions work on both owning sides with one canonical catalog or uploaded object. Wrap changes use document history. The source canvas, projected patches, optional silhouette mask and camera share native preview coordinates. On an oversized frame the Inspector explains the capacity limit. Saved lower-flank mappings still render with their original profile. [Registration, compatibility and limitations](../spikes/hoodie-edge-wrap-preview.md)

A localized selected-object marker, pressed contextual toggle and Layers badge expose the wrap state. Linked fragments select their source by pointer or keyboard. The new Hoodie outline reuses each registered contour, stays aligned under zoom and pan and persists as a workspace preference. [Wrap indicators, four directions and corners](../spikes/evidence/studio-refinement/edge-wrap.webp), [Arabic light and English dark outlines](../spikes/evidence/studio-refinement/hoodie-outline.webp)

All 16 focused unit tests and all six focused EN/AR development browser cases passed. Tests sample the native PNG boundaries at the shoulder, cuff, body and vertical center runs and the actual destination canvas at asymmetric markers, including a clear window, rotated and independently stretched dimensions, both flip flags and 65% opacity. The browser suite also verifies separate clipping, Undo/Redo, deletion, source selection and unchanged history when showing the outlining guide. The upper, hem and cuff links remain creative previews without supplier-approved production placement.

## Group F verification checkpoint

The application changes for A–E are integrated. The production gate starts with formatting, ESLint, TypeScript, Vitest and the Next production build. The focused browser gate then exercises the new Studio suites and the existing camera, seams and transforms. The complete suite follows on the stable build. One development navigation test still requires distinguishing a new browser document from ordinary client-side Studio navigation. Logs for the gates are retained under the ignored .cache directory.

The first integrated production browser pass completed 56/58. The new mobile destinations made a legacy Layers query ambiguous, so the test now addresses the original Inspector tab explicitly. A second regression was real. Chromium sometimes suppressed the next native button click after a snapped artwork drag. The surface now claims the native single-touch move only while it owns an artwork gesture. Independent touch probes confirmed the Hand control received its next native click. The seven production upload cases passed, including leaving the Studio and returning with browser Back. The next action is to rebuild and rerun all 58 focused cases with both corrections, then run the complete suite.

The corrected production build passed all 197 unit tests and all 58 focused browser cases in 106.4 seconds with zero failed, flaky, retried or skipped cases. Both touch regressions passed on the frozen build. Group F now runs the complete Chromium suite against the same build with two workers. The next action is to inspect the full JSON report, compare its coverage against the incoming 228 cases, verify asset hashes and record the final review findings.

The first full production run completed all 254 cases. It passed 248. Six failures were the English and Arabic instances of three cases. Restored the 20px garment-view icons at 320px, separated the brand status from centered navigation at intermediate desktop widths, and made the enabled grid visible in fullscreen. The fullscreen and 600% zoom tests now check persisted on/off state and actual adaptive grid spacing. At 600% the lattice subdivides to 24 CSS pixels. The corrected layout retained 44px view buttons and a 247px closed garment viewport at 320 × 568. The expanded acceptance gate covers 64 cases before the final 254-case run. Earlier complete results are retained under ignored .cache/studio-upload-first-full.json.

The rebuilt production candidate passed all 64 focused cases in 151.3 seconds. The final complete suite is running on the same build. Its JSON output is retained at .cache/studio-upload-accepted-full.json.

The final 820 × 1180 tablet capture shows the complete back hoodie, the selected Crown and its toolbar above the docked Library. All three category labels fit on one row, and all four artwork cards retain a separate Add action. The garment viewport measured 804 × 401.69 CSS pixels with zero horizontal page overflow. [English light tablet library](../spikes/evidence/studio-refinement/tablet-library.webp)

## Final review

All eleven refinements and the local image import feature are ready for user review. The canonical document remains v2. Existing lower-flank registration retains its original interpretation, and newly enabled wraps use the four-direction registration. The new versioned Grid, Snap and Outline preferences are presentation state. Existing panel arrangements retain their own preference keys.

| Final production gate |  Result |       Duration |
| --------------------- | ------: | -------------: |
| Vitest                | 197/197 |        0.910 s |
| Focused Chromium      |   64/64 |  2 min 31.27 s |
| Complete Chromium     | 254/254 | 12 min 03.23 s |

Both browser gates finished with zero failures, flaky cases, retries or skips. The 30 existing spec files retain their 228 cases. Four additional files contribute 26 cases. Formatting, ESLint, TypeScript and the production build passed through `npm.cmd run check`. The final diff passed whitespace checks. Four catalog artwork originals and two garment PNGs matched their recorded byte lengths and SHA-256 digests.

The working tree contains 43 modified tracked files and 107 untracked files on the original HEAD, with nothing staged. This total includes the recovered local work. The [verification record](../spikes/evidence/studio-refinement/verification.json) lists each path and Git status, exact test counts by file, timings and the six source digests. The package manifest and lockfile have no changes. Optional regeneration of the checked geometry uses Python, NumPy, OpenCV and Shapely; their authoring versions are recorded with the registration measurements.

### Review boundaries

- The interactive editor is verified in Chromium, including emulated touch, reduced motion, Arabic RTL, English LTR, dark and light modes and three device-size classes. Native iOS/Android pickers, physical multitouch/stylus/trackpad input, real low-memory behavior, Safari/Firefox, assistive technology with a human operator and native Arabic editorial review remain unverified.
- The black hoodie's shoulder, cuff, hood and hem relationships are visual approximations. Source data, texture orientation, transparency and existing calibration identifiers are preserved. Manufacturing requires measured garment patterns and approved print specifications. [Mapping evidence and limits](../spikes/hoodie-edge-wrap-preview.md)
- User images are local to the browser session. Text editing, production uploads, durable project saving, pricing, checkout and print export remain deferred. The existing dependency risk documented in the [Picomatch security review](security-review.md) remains open.
- The next action is user review of the local working tree. The staged index is empty.
