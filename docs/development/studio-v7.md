# Studio V7 · local work log

Verified [checkpoint/studio-v6-before-3d](https://github.com/oMZ3Go/ONYX/commit/b921d3fe92569ebac7e02abb11c22f89e82acb2e) at b921d3fe92569ebac7e02abb11c22f89e82acb2e via ls-remote before starting feat/studio-v7-3d-view. No V7 publication. Machine-specific next.config.ts, environment, caches, private comparison weights and generated studio:models outputs stay local.

1. Rest coverage
2. Hood motion
3. Explicit visibility
4. Chat typography
5. Confirmation
6. Message entrances
7. Deadline ring
8. Tooltips
9. Dock alignment
10. Layer names
11. Original 3D garment and shared artwork

V6 baseline verified. Next trace masks and occlusion, then prove the integrated preview. Evidence stays in .cache/v7 with synthetic artwork only.

## First integrated pass

1–3 implemented in vector-hoodie, controller, placement and hood-fold. Shared the hood setting with Review. Typecheck and 25 mask, controller and part tests passed at first slice. 11. build-studio-hoodie.mjs, three/ and PreviewMode work in Studio. Dev Chromium verified separate rear 24 R and hood 37 prints. Edited hood X from 884 to 930 in 3D and returned to 2D. Eight views exposed neckline contact and sleeve gaps. Rebuilt crown, joins, folds and baked occlusion. Next check profile fit, UV sampling and picking.
4–10 implemented in rabbit/, Tooltips, workspace and editor. Next verify browser workflows, refine model, run final checks and record local evidence.

## Mapping and interaction pass

Rebuilt shoulders, sleeve joins, cuff and belt UVs from vector corner landmarks after finding a front armhole outlier. Inspected white, blue and black from eight angles, above and underneath. Lowered the shoulders, eased the hood back, softened the elbow folds and realigned the front facings. Pass 4 covers 99.87% of front and rear non-hood mask pixels, 99.95% of the rear hood and 99.38% of the front rim at native scale. Boundaries are raster estimates. Existing clipping controls the actual ink. See .cache/v7/mesh-audit.cjs and measure.cjs locally.

Synthetic V6 hood.ox reopened with both original IDs and transforms. V7 tests exercise picking, animation, both Move and drag with Undo/Redo, save, reopen, import, unsupported WebGL, context loss, a late Rabbit reply and clock suspension. Switched the avatar to the existing Fold source and the shared lazy Three installation. The public Fold distribution is intact. Adjusted keyboard focus on direct Review exit after a production failure. Next run the final production checks and capture the visual evidence.

## V7.1 resume

Local backup .cache/v7/backup-v7.0 includes the original garment, charts, work in progress and diagnostic scripts. SHA256 starts CE3EA5267748 on both mesh copies. Blender 5.0.0 available under Program Files/Blender Foundation. Inspected the original reel at 11.7–12.2s and 12.7–12.85s. The lilac cut has vertical weight and uneven sleeve compression. Next reproduce keyboard history, then prove a sleeve drag through the shared controller.

## Menu, pointer and history slice

Replaced the segmented controls with three/view-menu.tsx. On the V7 mesh and production Chromium, .cache/v7/drag.cjs moved sleeve R 27 from (482,383) to (440.44,413.12), returned to 2D and passed Undo then Ctrl+Y. Three-dimensional resize and rotation also changed the original transform. .cache/v7/history.cjs reproduced Arabic KeyZ ignoring Undo and Ctrl+Z removing the previous layer mid-drag. Both now pass. Direct Review exit focuses Continue. Next author Blender shape keys and inspect clay views.

## Blender authoring pass 2

scripts/studio-3d/author.py builds authoring/studio-3d/ONYX-hoodie-v7.1.blend. First clay views exposed support clipping and round shoulders. Reworked cross sections, sleeve balance and support depth. Second renders in .cache/v7/clay-*.png. Exported ONYX3D02 with 11 corrective shapes. Next view in Studio via node .cache/v7/poses.cjs on port 3143.

## Third drape and interaction pass

Reworked hood depth, hem and cuff gathers, asymmetric swing and held shoulders in Blender 5.0.0. New clay renders in .cache/v7/clay-*.png. Browser pass 2 exposed Review overlap at 320px. Corrected the compact grid and grip offsets. Added indexed ray bounds and reuse of WebGL artwork textures. npm run build passed. Next inspect .cache/v7/passes71.log and second71.log for fresh projection checks, view menu and keyboard regression.

## Direct editing and UV evidence

e2e/design-studio-v71.spec.ts passed six drag, touch, walk and .ox cases. Corrected the seventh fixture to expose Rest before reading its hidden DOM target. Unit test replays three closed cycles with fixed UVs. .cache/v7/uv.json uses 1066×677 back images. Mean 0.6125, maximum 2.39 template px at (624,392). Independent software projection of the 14 px radius dots leaves ≤0.273 screen px rear residual, ≤0.254 across four walk frames and ≤0.831 at 45°. .cache/v7/performance.json measured Rabbit ready and no idle draws. Next verify compact Review shortcuts and the decoded paint cache on production.

## Pose envelope, Review and asset round trip

Low-angle side shots revealed a cropped T-Pose cuff. three/framing.ts bounds perspective at both meridians using the exported pose profiles. The three-cycle test covers extreme pitches and mobile framing. Reopened the .blend in Blender 5.0 and re-exported to .cache/v7/reexport. SHA256 exactly matched public/studio-3d/hoodie-v2.bin (C2C9B00E…). Review now reserves space for the narrow camera controls. Production preview 3143. Next inspect .cache/v7/suite71.log, arphone71.log, enphone71.log and re-record movie.cjs.

## V7.2 starting point

Extracted .cache/v72/brief and verified the specification SHA256 (626C8DCD…). Inspected all nine supplied images. The 194-case run completed 2026-12-30 22:18 Damascus with 182 passed, 12 failed (.cache/v7/suite71.log). No runner or preview remained. Preserved uncommitted sources, authoring, scripts and V2 binary at .cache/v72/backup-v7.1. Verified both binary hashes. Rebuilt baseline. .cache/v72/match.cjs captured the white views. At 1540×994, ds-canvas 1176×843 contained a 1066×677 WebGL buffer. Next rebuild open panels and lining in Blender.

## V7.2 geometry and runtime

Blender 5.0.0 author.py -- --clay, three shape passes. Saved authoring/studio-3d/ONYX-hoodie-v7.2.blend, public/studio-3d/hoodie-v3.bin with original mapped charts. Removed rounded arm caps, lengthened body, rebuilt cuffs and sewn collar with lining. Implemented exterior-only ink and hit normals, spring rig, yarn LOD, full-size buffer and shared controls in three/ and components/. First studio check confirms no 320–810 px overflow. Next compare the exported third pass, test Review and re-run registration.

## V7.2 registration and input

Rebuilt the nape return along the curved back. The fourth pass split the rear targets at (624,392) and (1150,390) on the unprinted raised cords. Integrated seams in the printed panels and eased the sleeve head in pass six. Earlier passes saved in .cache/v72. Focus suite 47/48 then 7/7 including hydration fix and new idle/physics check. Three loop and inner ray test passed. Next check the sixth Blender export, production registration, mobile layouts and timing.

## V7.2 production pass and final fitting

The first full production suite passed 195/195 (.cache/v72/suite72.log). The sixth cut measured 0.404 template px mean on the rear, maximum independent residual 0.207 screen px over four Walk frames. V6 proof archive restored both transforms. Staged no files. The label on the two halves of the shoulder now lights continuously. Adjusted the hood roll in three more Blender iterations and moved the changing interaction callbacks from props into a ref after the lint check. Next run the final build and isolated check.

## V7.2 final garment, 31 December 2026

Saved the ninth cut in Blender 5.0.0, sewed the lining returns and reopened the source. The independent re-export, public file and 3143 response are 1,513,882 bytes, SHA256 945210FEFBFD03BED271545FD21022F534130A55EC43D9C6DB9DBF3DEAB06955. Final 1066 × 677 grid check in .cache/v72/uv.json gives 0.326 template px mean, 0.195 screen px max rear residual, 0.228 over four stride frames and 0.292 at 45°. Nine interior taps registered zero artwork hits. 436% zoom survived fullscreen. Both mobile runs reached 221% by pinch. npm run check in an isolated copy using HEAD next.config.ts passed with 572 tests. The original workspace config remains untouched. Next verify timings, recording and review the one intermittent ink test.

## V7.3 entry

Read the identical V7.3 brief (157B4D61…) and ten images. Preserved 432 files with hashes in .cache/v73/backup-v7.2 and manifest.txt. V7.2 suite72 passed 195, production passed 194 and failed the shape HEX blur. Isolated 1/1 and grouped 34/34 passed. Guarded the delayed placement focus in vector-library.tsx. At 1450×940 the old WebGL surface stopped at the layout padding (x16,y76 instead of x0,y64). V7.2 SwiftShader Walk 69 ms median, 0 idle draws. Next author ONYX3D04 and verify in production.

## V7.3 · geometry and integrated viewport

Blender 5 passes 1–3 are in scripts/studio-3d and authoring/studio-3d/ONYX-hoodie-v7.3.blend. The app loads hoodie-v4.bin. Corrected the profile gap after inspecting the second pass, eased shoulder support and rebuilt both 8-sample clips. Integrated screen-space selection, pan/orbit, alignment, silhouette, inertia and playback in three/. Production 3143 pass b inspected in .cache/v73. Both mobile languages pinch to 221% and touch move records one change. Follow up the dual-panel gutter, palette, cold entry and release suite before signoff.

## V7.3 · fourth Blender pass and gestures

Refined the armhole, wrist, shoulder supports, asymmetric hood return and swing in pattern.py. Browser evidence for pass 3 in .cache/v73/c-{angles,hood,motion}.jpg. New v4 data on disk. Corrected the inner WebGL gutter using actual panel edges. edges.json samples 212% and 436% on both sides of all four previous cutoffs (clear of floating buttons). Verified X=887, 90°, Alt, camera separation, cold Walk and deliberate selection during load. New e2e/design-studio-v73.spec.ts, production rerun in focus2.log. Next inspect the final material, reproduce the export and run release checks.

## V7.3 · fifth fitting

The 26 focused tests and portable check (573 tests) passed on pass 4. Matched silhouettes showed a low rim, so raised it and added a diagonal fold in pass 5. Browser e-* images show the cavity open from above. Moved the outline to the exterior after seeing partial masking at an oblique sleeve mark. Rebuild, re-export, compare final-* and run the complete production suite including the new shared Review test.

## V7.3 · production resume

The first 201-case run stopped with 135 confirmed passes and no active runner. The local server on 3143 is back on the same production build. New log .cache/v73/suite73-resumed.log. Final V4 SHA256 BCBE77642F014FBCFA29CE010B70EF0AB6189D0D1961710D46D4F6A8245C59EA matches the reopened Blender export and both HTTP downloads. 573 tests and portable check passed. The asymmetric print test preserved all three IDs and transforms through the five poses, physics and .ox. Nine interior probes missed, the exterior control hit. Next finish the suite, isolated profiling and recording.

## V7.3 · production browser suite

The resumed production suite passed 201/201 in 4.1 min (.cache/v73/suite73-resumed.log, PID 9092 preview at 127.0.0.1:3143). Production source files are unchanged since the fresh build. New startup, Review sharing, outline and deferred ink focus tests passed. Final mapping in .cache/v73/uv.json, 1066 × 677. Rear mean 0.538 template px with the hood hidden. Independent screen maxima 0.207 Walk and 0.268 Wave, four frames each, 0.373 at 45 degrees. The outward outline reduced occlusion at the oblique sleeve mark. Next confirm isolated timings and video playback.

## V7.3 · verified handoff, 31 December 2026

Release preview http://127.0.0.1:3143/ar/design-studio on feat/studio-v7-3d-view, b921d3f plus preserved local work. No Git staging, publishing or deployment. Five Blender passes. Edit authoring/studio-3d/ONYX-hoodie-v7.3.blend and follow the adjacent README to export public/studio-3d/hoodie-v4.bin (1,797,927 bytes). The V7.2 source and V3 asset remain intact.

Local lint, typecheck, 573/573 unit tests, production build and 201/201 browser tests passed. Local npm run check stops at the preserved next.config.ts formatting difference. The separate candidate using the repository version of that one file passed npm run check. The production preview uses the local configuration.

See .cache/v73/index.html or ONYX-V7.3-review.zip in that directory for the 71.44 s recording, visual comparisons, grid, probe and timing data. All 27 archive entries verified. Low quality SwiftShader, grid and Rabbit visible, 1104 × 813. Median frame times were 45.6 ms orbit, 47.1 Walk and 47.5 Wave with zero idle draws. All five contexts closed. Arabic and English touch checks used browser emulation. Physical devices remain untested. No pending verification jobs. For another session check .cache/v73/preview.pid and port 3143 before starting a new server.

## V7.4 · start from V7.3

Verified all 433 baseline copies in .cache/v74/backup-v7.3. Blender 5 opened the V7.3 rig with 20 key blocks and saved ONYX-hoodie-v7.4.blend. before520.png reproduces the 1461 × 900 buffer at (0,64) on a 1917 × 1027 studio, loading hoodie-v4.bin. Checklist 1–3 sleeve reach, circumference and folds, 4 mouse, 5 toolbar, 6 full viewport, 7 inertia, 8 seams, 9 transition, 10 Rabbit. Next refit and export v5.

## V7.4 · first integrated fitting and viewport

`scripts/studio-3d/refit.py` → `authoring/studio-3d/ONYX-hoodie-v7.4.blend` → `public/studio-3d/hoodie-v5.bin`. Relaxed paths −4.98/−5.00%, cuffs +4.10%. Clay and browser pose sheets in `.cache/v74/`. Production port 3143 loaded v5 (1,925,240 bytes). 520% canvas now 1917×1027. First grid maxima over four samples 0.167 px Walk / 0.247 px Wave. Next inspect stitches at 1×, motion, chrome gaps, transition and Rabbit before final regression.

## V7.4 · second cut, interaction and onboarding

Refit from V7.3 in Blender 5.0.0. Smoothed wrist compression along the grain. Relaxed −5.02/−5.04%, both openings +4.10%. `three/` now uses v5, a full Studio projection, cached geometry, fades, Space and local cloth response. `rabbit/tour.tsx` provides 18 steps in three chapters. The second production pass passed 26 targeted browser tests. `coverage.json` shows ink under the full dock and both bars, `inside-rays.json` shows nine clean interior rays. V6 transforms reopened unchanged twice. Next verify final Blender re-export, transition, physics, responsive tour, performance and full suite.

## V7.5 · preserved baseline

Read the matching V7.5 ZIP and brief (F77CD0CA…DC0F), inspected the three references and backed up 342 files under `.cache/v75/v74-backup`. At 320×568 V7.4 scrolled the X field to y=463 with an accessible 136×44 input (`v74-field.png`). Port 3143, three independent `profile.cjs before` runs, 390×844, DPR 1, high quality SwiftShader. V7.4 Blender re-export matched SHA-256 51E29FCB…BF735. Next implement isolated practice, single Rabbit, active controls and responsive interaction.

## V7.5 · Training session and sleeve fitting

The connected card, isolated editor, in-memory project shelf and 15 lessons are in rabbit/, studio-shell and the normal Studio components. Mobile 320 and desktop sample → handles → Edit → revealed opacity → Undo/Redo verified. First 96-step sweep exposed missing anchors, a locked visibility target and the second size dialog. Fixes in progress. Blender 5 tailor.py → ONYX-hoodie-v7.5.blend (−1.34% neutral, unchanged cuff circumference), public/studio-3d/hoodie-v6.bin, re-export SHA256 A6B265B2CD3EA8CFE840E8BEAA8AF8FC168C9049C917090A3E656613704B1678. Next verify actual touch, matched poses, pan, performance and release suites.

## V7.5 · Follow-up from three screenshots

Initial 320 touch run reached transforms, opacity, Undo, Redo, two-finger pan, cloth grip, poses, Walk, Wave, Physics, exit. 10/11 first browser checks, 320 height shrink exposed a 12 px inspector. Refit to 184 px minimum. Replacing the default viewport rectangle with clipped target outlines and an interaction allowlist. Same Rabbit renderer now has an instructor camera. Removed Move Hint, added header/background dragging, local icon tooltips and resume via public samples. Next check both languages, actual clipping and gesture access. Baseline and intermediate profile traces saved under .cache/v75. Keep next.config.ts and all staged state untouched.

## V7.5 · First-run walkthrough and release pass

The screenshot follow-up uses an orthographic bust on the same actor, real-element outlines, a pointer-dragged card and per-task interaction restrictions. Fifteen lessons now comprise 87 steps. Arabic desktop and 320 phone, English 320 phone completed. The English desktop walkthrough reached the end but one archive took longer than the initial harness allowance. Added busy feedback and cancellation for repeated archives. 574 unit checks and 42 focused checks passed. First extended suite 211/213 found the old 44 px Hand slot in 2D had shrunk to 38.5. Restored that slot. New production build, isolated profiling and release verification next. Re-open .cache/v75/preview.pid, perf-final.log and suite-final.log on resume.

## V7.5 · Candidate 5244

Production preview on 127.0.0.1:3143. Served asset matched both Blender exports, HTTP 200. Same model timing runs in .cache/v75/perf-final.log. The first 213-test suite was on the pre-correction build. Recheck both 320 Hand tests, archive readiness, the changed step feedback, all four journeys, and the complete production suite. Format check still preserves the machine next.config.ts. Evidence and utility scripts stay in the local .cache/v75 directory.

## V7.5 · Post-drag touch check

The production suite reached 213/213. A second uninterrupted walkthrough at 390 × 844 caught Chromium suppressing the first tap after a fast drag in both locales. A new test failed on the old preview with intro instead of pan. Claim touchmove only while the card owns a drag. Retest the production build, continuous courses and the isolated candidate. Keep the original next.config.ts.

## V7.5 · Portrait and progression

Recovered 214/214 on the touch fix. Isolated checks had a 5s deform timeout while competing with SwiftShader. Rerun alone. Reframed the same actor with lifted wrists, directional gaze and inset portrait. Added a narrow grip, three sections, step-scoped drag, transient spotlight, automatic lessons and chapter cheers. First continuous pass found color and layer tooltips blocking advancement. Exclude tooltips and retest. Basics now teaches a 15° numeric turn before image opacity. Both old and new courses contain 87 positions. Preserve all earlier files and machine next.config.ts.

## V7.5 · Original motion and integrated card

The first connected passes at 320, 390, 768 and desktop completed all 87 steps. The latest visual direction supersedes the inset pose. Removed all temporary changes to joint rotations and scale. The shared instructor camera allows both ears above the circular background and leaves the original hand paths alone. Restored a single blurred surface with a tinted header and retained the progress line. Recheck the latest production build, phone recording, six language and device runs, timing and browser suite.

## V7.5 · Verified instructor card

Latest request keeps the original silhouette and progress line. Ortho framing shows the original unmodified hands, ears above the circular backdrop, one header tint and 12 px backdrop blur. Low effects and reduced transparency use an opaque panel. Confirmed the production CSS after removing a duplicate prefixed declaration. No changes to the GLB or animation tracks.

Final local production PID 10956 at http://127.0.0.1:3143. Both Studio locales returned 200. hoodie-v6.bin matched the local file and Blender re-export. npm run build succeeded. Isolated npm run check (HEAD next.config.ts only) passed formatting, lint, types, 574/574 and build. Local next.config.ts remained byte-identical with its original formatting mismatch. The production e2e selection in .cache/v75/suite-216.log passed 216/216. Chromium touch/pointer journeys completed 87/87 each for Arabic and English desktop, phone and tablet, using direct controls and Show me. One fast English desktop deselect needed help. Three direct repeat trials passed. No residual restrictions. Check .cache/v75/course.json, access.log, blank.log, phone.webm and index.html.

Three matched high-quality SwiftShader runs per V7.5 revision. Rabbit alone stable, slower 3D including standalone Walk. Active introductory tour over Walk measured separately at 20 garment draws/s or 22.7 minimized, zero minimized actor draws. No physical phone or hardware GPU claim. Evidence in .cache/v75/tour-performance.md, paired.json and ONYX-V7.5-review.zip. Local changes only.
