# Hoodie decoration surface and vertical paint registration

Clip to Hoodie now controls the final visibility of the composited artwork on each garment. The Front preserves its exterior hood lip and removes ink from the visible inner opening. The Back retains its exterior hood fabric. The controls, selection bounds and garment photography remain on separate layers. [Front hood at 200%](evidence/studio-text/front-hood-surface.webp), [image and shaped-text comparisons](evidence/studio-text/composited-text-and-texture.webp)

## Defects reproduced

- On the incoming production build a solid magenta image at Front native coordinate (887, 92) remained magenta with Clip enabled. The pixel was RGB (239, 41, 169) and the pointer hit the artwork. The original photo has alpha 253 there, as it does on much of the exterior torso. Its outer cutout cannot distinguish the interior lining.
- Photo opacity also attenuated opaque artwork on fabric. At native (887, 310), an input of (241, 41, 170) appeared as (239, 41, 169). The Front has 615,236 pixels at alpha 253, with smaller values throughout its fully covered interior.
- With clipping off, the viewport-sized bitmap ended at the central stage's vertical boundaries. At 1440 × 900 it painted only y=156 through y=708. The visible Front torso reached y=722 after downward panning. Upward panning moved fabric above y=156. Horizontal gutters already extended under the desktop panel columns.
- The two Clip settings also selected different backing dimensions, sampling densities and canvas origins. A fine checker at fractional scaling revealed that removing the mask pass could introduce additional compositing differences even after sharing the same backing. The final implementation keeps one plane allocation and one alpha compositing pass in both settings. [Measurements and source hashes](evidence/studio-text/decoration-surface.json)

## Exterior coverage and registration

Both PNG originals have a 1774 × 887 native coordinate space. The 1600 × 800 WebP mockups share its 2:1 aspect ratio. The renderer registers each mask to the same garment plane used by its responsive preview and original image.

Each variant surface is generated once from the SHA-256-identified native image. Fully covered fabric maps to opacity 255. A two-native-pixel neighborhood distinguishes that fabric from transparent space around the outer silhouette. At the actual boundary, the mask retains the photograph's continuous alpha transition, normalized to its observed interior coverage of 253. A native test checks every body and sleeve threshold crossing below row 240 against the original, with a maximum edge difference of two alpha levels. The shipped masks measure 49,435 bytes for Front and 48,842 bytes for Back. Regenerate them with `node scripts/hoodie-decoration-surfaces.mjs`. [Generator](../../scripts/hoodie-decoration-surfaces.mjs), [native-space contour and photo identities](../../src/modules/design-studio/editor/hoodie-surfaces.json)

The Front opening has its own traced Bézier path. It follows the back collar's inner stitch from the left and right lips near (724, 52) and (1049, 52), the mouth near (887, 30), and the inner V near (887, 208). The generator subtracts its antialiased coverage from the Front decoration mask. Native samples on both sides of the sloping fold, the exterior top lip, the opening and the neckline verify the distinction. The side-specific outer contours continue to drive the optional Outline and the provisional front/back wrap registration. Supplier patterns would be required to certify printable or sewn surfaces.

## Paint, panning and hit testing

Catalog bitmaps, resolved uploads, shaped text, stroke, shadow and incoming linked fragments paint into each side's isolated Konva artwork layer. The original bitmap, ordered object list and text style run through the same renderer in either Clip setting. The artwork plane receives either the registered surface coverage or an opaque identity mask. A transparent region in one object therefore reveals lower objects. Each linked fragment receives the destination garment's coverage after projection.

A visible object inside its native document rectangle uses a garment-sized canvas that moves with the camera. Ink extending beyond that rectangle uses a screen-sized canvas that includes the Studio's visible top and bottom gutters, plus the applicable desktop side gutters. The one camera origin drives both mask placement and drawing. Pointer translation changes that origin without allocating a new bitmap. Both allocation paths retain the existing limit of 4,194,304 backing pixels and 4096 pixels per edge.

During a desktop column drag, the compact artwork plane follows the garment's live CSS dimensions while its logical Konva dimensions remain stable. On release, one pixel-density update restores the settled fit. A 16-sample production comparison recorded 64 backing-dimension writes and 6.2 ms in the canvas setters before this change. Across three corrected runs, the compact bitmap had zero writes during the drag and one width/height pair on release. Its displayed bounds matched the garment at all 48 samples. The expanded 1440 × 900 bitmap had zero writes throughout. Both paths reused their original canvas and decoded image. [Column resize measurements](evidence/studio-text/column-resize-backing.json)

Artwork hit regions are restricted to the corresponding silhouette and exclude the same Front opening when clipping is enabled. A fully occluded object remains available through Layers. Within the valid material, pointer selection uses the transformed object frame, including intentional holes in its bitmap. Resize handles, direct text editing and contextual controls remain outside the surface mask. Clipping changes workspace state and preserves transforms, original bytes, font settings, document revision and history.

## Final-pixel checks

The browser uses three independent references from one scene: garment-only, full artwork and clipped artwork. It samples actual screenshots at device resolution. The corpus includes PNG, JPEG and WebP uploads over a solid catalog fixture, a labeled asymmetric shape, fine diagonals, a checkerboard, transparent gradients, rotation, two flips, independent stretching and 62% opacity.

| Surface and scale                        | Interior samples | Exterior samples | Opening samples | Maximum per-channel error in the three regions |
| ---------------------------------------- | ---------------: | ---------------: | --------------: | ---------------------------------------------: |
| Front, DPR 1, 125% zoom                  |           56,372 |           20,370 |           1,634 |                                              0 |
| Back, DPR 2                              |          179,623 |           53,556 |               0 |                                              0 |
| Front in Both, DPR 3                     |           76,342 |           27,770 |           2,150 |                                              0 |
| Shaped Front text with stroke and shadow |            7,790 |              758 |           1,274 |                                              0 |

The outer silhouette and collar boundaries have antialiasing, so the color table uses independently identified interior and exterior regions. Pixel-identical results after restoring Clip also check that the operation preserves detail and transparency. A Back hem projected to Front kept its bright exterior hood lip while the ink in the inner opening matched the bare garment. An additional text projection used the two original native alpha channels to pair flank coordinates. The mapped output passed 192 fill, 184 outline and 305 shadow color checks. [Browser specifications](../../e2e/design-studio-decoration-surface.spec.ts)

Five directional pan scenarios exercised Front, Back and Both, including horizontal and diagonal movement. Each sampled 3,364 independently expected opaque artwork pixels underneath any controls or panel. All reported the full expected RGBA. Each also verified actual unobscured screen pixels beyond the old interaction boundary. Those final comparison samples totaled 8,199 and had zero per-channel error. Fit and fullscreen retained the backing bounds. A separate touch-enabled DPR 2 inspection checked the Front opening and exterior after portrait/landscape changes at 390 × 844, 844 × 390, 820 × 1180 and 1440 × 900. [Pan, responsive and text readings](evidence/studio-text/decoration-surface.json)
