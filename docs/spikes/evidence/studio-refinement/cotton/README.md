# ONYX garment materials

The matched [dark](fitted-dark.webp) and [light](fitted-light.webp) comparisons show the original SVG shading on the left and the new cotton profile on the right. Chromium captured the fitted garment at 1540 × 940 CSS pixels, DPR 1, with guides off and reduced motion. The images use the preceding 03.2 production preview and the 03.3 production candidate. Both are local Windows builds.

The [detail sheet](fibre-details.webp) compares matching regions of the original black photograph, the earlier black SVG and the three cotton faces. It covers both hoods, the pocket, sleeve seam, cuff and waistband. The sheet uses the native image files and a common neutral backdrop.

See the [desktop color control](swatches-en.webp), [Arabic touch control](swatches-ar.webp) and [short interaction recording](dyes.webm). The recording uses a 1440 × 900 viewport with normal motion. During the three changes in Both view, 189 browser animation-frame observations showed matching requested image colors and matching opacity on the two faces, with no uncovered frame. This measures the browser’s image state and animation styles. The cropped recording shows the visual result. The phone screenshot uses touch emulation at 390 × 844. Physical-device performance and fabric color matching remain unverified.

## Preparation and registration

The approved SVG starts with a `#222224` fill. White stops in `body-light` and `chest-light` raise the shoulder and torso luminance. Separate sleeve, cuff and fold gradients amplify the smooth highlights. In the front photograph, overlaying the cut paths on an exposure-amplified reference showed the seams and pocket already followed those contours. The new material therefore uses one photographic detail layer without the older highlight overlays.

Run `node scripts/derive-cotton-material.mjs` from the repository root with the locked Sharp package. The offline process rejects transparent RGB, extends the interior color into the narrow differences between photograph and SVG, and derives intensity and filtered light from the approved black photographs. Smooth midtones, higher-contrast contact seams and fine weave receive separate gains. The front opening uses its registered lining shadow. The outside alpha comes from the union of the SVG fabric cuts. The separate decoration surface still excludes the opening.

The following median sRGB samples use the same torso rectangle on both faces, at (690, 315) with width 394 and height 233 in the 1774 × 887 coordinate space. The SVG reference uses Sharp at its native dimensions.

| Face  | Photo     | Previous SVG | Cotton Black | Cotton White | Cotton Blue |
| ----- | --------- | ------------ | ------------ | ------------ | ----------- |
| Front | `#0F0F0F` | `#272729`    | `#0F0F0F`    | `#EBEAE7`    | `#255487`   |
| Back  | `#101010` | `#272729`    | `#101010`    | `#EBEAE7`    | `#255487`   |

The first white and blue trials amplified low-frequency dye variation into visible mottling. Reducing the midtone gain while preserving the recesses removed the blotchy effect. A light-workspace shadow improves separation around white cuffs and shoulders. That workspace effect is excluded from artwork, thumbnails and garment exports.

## Resources and testing

New registered designs carry the optional `cotton-v1` material profile. Its six lossless WebPs add 2,056,438 bytes to an editable archive before ZIP metadata. The live editor decodes the requested face pair before changing the displayed color. The previous material remains under the incoming image during a 200 ms fade. Reduced motion swaps the pair directly. Camera and artwork edits reuse the registered assets without running Sharp or recomputing fabric maps.

The garment material unit tests check resource integrity, coverage, dye behavior and compatibility. Browser tests in `design-studio-material.spec.ts` exercise a deliberately delayed back image, keyboard navigation, Undo/Redo, 320 × 568 RTL touch input and the original `blue-atelier.ox`. The latter keeps its original vector shading and layer cuts. The vector-project browser test checks exported base pixels against the native cotton files and reopens the archive with network access to the Studio materials blocked.

The [editable Dawn example](../dawn.ox) comes from `design-studio-refinement-journey.spec.ts`. Import it in Saved designs to inspect a blue hoodie with a circular pocket image, mirrored lasso masks, Arabic text and wrapped flames. Review shows size L and quantity two. The test generates both uploaded drawings, restarts the browser with the original profile, edits the masks, exports the design and compares all PNG pixels after a clean import. It then moves the pocket image and exports again.
