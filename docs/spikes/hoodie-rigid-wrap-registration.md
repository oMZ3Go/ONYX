# Rigid edge registration for the black hoodie

The third preview mapping pairs twelve named contacts on each native 1774 × 887 photograph. The logical object, its crop, text layout, vector paths and affine transform remain in their source document. Each contact paints that original through one rigid transform. A circle keeps its radius. Matching a sloping sleeve can rotate the continuation appreciably.

## What failed on the incoming build

The previous all-edge mapping used 290 Front and 285 Back scanline charts. Each chart had unit area scale, but 162 charts on each face had absolute shear greater than one. The largest shear was 101. A unit vector along its sheared axis became approximately 101 units long. This explains the long, thin stripes and distorted grid cells despite previous area tests passing.

The old authoring pass also reserved both faces before seeing the placed object. Other scanlines and contact families claimed parts of the paired sleeve or cuff even when artwork never crossed those contacts. On a 320-pixel-wide asymmetric design centered at Front (440, 335), the incoming Back canvas contained 16 connected ink components larger than 60 native pixels. A Front cuff placement produced 17. The final bitmap contained the misplaced pixels, so expanding the renderer bounds or increasing DPR could not correct their positions. The asymmetric reference exposed differential shearing and displacement. It did not show a global mirror or a recursive duplicate logical object. [Full-face comparison](evidence/wrap-stickers-shapes/wrapping/sleeve-placement.webp)

## Registered contacts and ownership

| Native contact              | Paired contact on the other face                         | Registered extent                                                                      |
| --------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Left and right torso        | Opposite torso flank                                     | From underarm to hem, bounded within 360 preview pixels of both contacts               |
| Crown and hem               | Center crown to center hem, in either direction          | Within 360 pixels, with the actual destination alpha contour limiting the usable width |
| Left and right hood sides   | Opposite hood side                                       | Crown shoulder to lower hood junction, within 155 pixels                               |
| Outer sleeves and shoulders | Corresponding outer sleeve on the opposite physical side | Neck to outer wrist, within 155 pixels                                                 |
| Inner sleeves               | Corresponding inner sleeve on the opposite physical side | Underarm to inner wrist, within 155 pixels                                             |
| Cuffs                       | Opposite cuff                                            | Outer wrist to inner wrist, within 155 pixels                                          |

Registration uses the original PNGs' alpha silhouettes. The authoring script verifies both source file hashes. Paired torso contacts use the center at native row 650 and their observed tangent. Sloped arm and hood contacts align their mid-arclength anchors and the tangent between their 18% and 82% positions. Crown and hem keep a horizontal tangent. An artwork sample below the Front hem at (875, 915) reaches Back (875, 46). The same off-garment sample below the Back hem reaches Front (875, 48).

Tangential sleeve and body endpoints end ten native pixels beyond the final measured landmark. The central crown spans the full measured hood width. Earlier round endpoint caps could reach 360 pixels past an underarm. A shoulder placement then left a detached streak on the opposite chest. A separate whole-face pixel check covers that area in both directions.

For a source point (p), the destination is (q = b + R(p-a)), where (a) and (b) are the registered contact anchors. (R) is a two-dimensional rotation. Its determinant is +1 and its singular values are both 1. The user's rotation, stretch, crop and mirror precede this transform. The garment mapping adds no shear, stretch or blanket reflection. A single translation of the entire photograph aligned the straight hem but failed the inclined sleeves. Fitting every scanline independently followed the photographed contours more closely at the cost seen in the grid. The rigid contacts preserve artwork proportions and bound the remaining registration error at curved joins.

Each chart intersects the finite source contact neighborhood with the native exterior and the inverse of the destination interior. Its preferred parts are nearest to the contact on both photographs, then nearest on the source. The runtime intersects these with the transformed object frame. If that frame crosses one or more measured seams, only those contacts participate. They can use adjacent unclaimed capacity. An entirely exterior frame uses its nearest registered source areas. The deterministic priority at a remaining tie follows chart order in the authored profile. Both source and destination areas are subtracted before accepting an overlapping fallback. Only this object's actual pieces reserve capacity.

At a real corner, two or more contacts can receive different parts of one object. The coverage polygons remain convex inside each clip. Removing numerically coincident vertices after clipping prevents a near-zero edge from creating a spurious dividing plane or an overlapping transparent patch. Source, target, selection and hit routing all use the accepted geometry. Unclaimed over-capacity pixels stay with the source and can be inspected with Clip to Hoodie off. Each destination object keeps its own normal layer order above incoming fragments. Incoming fragments follow their canonical source order. [All four corners in both directions](evidence/wrap-stickers-shapes/wrapping/corner-registration.webp)

The decoration mask is applied once on its own view. The Front collar opening remains excluded when clipping is active. Wrapping never changes the mask or the source object's layout. Behind the source outline, separate canvases render catalog pixels, uploaded PNG/JPEG/WebP, shaped Arabic/English text, sticker regions and parametric shapes through the same projected painter.

## Independent reference and reproduction

The review plates composite real browser canvas readbacks onto the corresponding original garment photographs. This shows the source remainder, including overflow. Separate live-page screenshots exercise the final decoration mask.

| Production sleeve comparison | Independent samples | Incoming samples over tolerance | Rigid samples over tolerance | Unexpected middle-chest pixels, incoming / rigid |
| ---------------------------- | ------------------: | ------------------------------: | ---------------------------: | -----------------------------------------------: |
| Front to Back                |               3,717 |                           3,668 |                           23 |                                        9,365 / 0 |
| Back to Front                |               4,287 |                           4,173 |                           53 |                                       12,033 / 0 |

The tolerance for this comparison is 15 levels per premultiplied RGBA channel. Mean maximum-channel error fell from 227.005 to 0.404 on Front-to-Back and from 209.918 to 2.415 on Back-to-Front. The measured cuff continuation forms one connected region in each direction. The transformed, recolored ring and two-color sticker also match their independently translated native source samples. [Editable vector comparisons](evidence/wrap-stickers-shapes/wrapping/vector-continuation.webp)

The numbered fixture has directional arrows, a continuous diagonal, horizontal and vertical bands, circles, a transparent window, a semitransparent gradient and Arabic/English lettering. The browser reference takes an unwrapped object painted away from the garment edge, moves that object to a contact and compares its original RGBA with the real opposite canvas at independently derived native coordinates. The sleeve test separately scans every eighth row of the unmodified PNG alpha, measures arclength and builds a reference transform without loading the application profile. It compares original fixture samples inside the independently identified sleeve strip. The largest error per sample uses premultiplied RGB and alpha on a 0–255 scale. Solid regions and smooth gradients are compared away from high-frequency raster transitions. Fine detail is visible in the close-ups. [Expected and actual sleeve pixels](evidence/wrap-stickers-shapes/wrapping/sleeve-reference.webp) · [Measured counts and errors](evidence/wrap-stickers-shapes/wrapping/independent-readings.json)

Run the production Studio builds on different local origins, then run the following from the repository root. The first command targets the incoming build and the second targets the candidate. Python comparison requires numpy, OpenCV and Pillow. The geometry authoring script additionally uses Shapely 2.1 or later. The application adds no dependency for the mapping.

```sh
node scripts/capture-hoodie-wrap-reference.mjs http://127.0.0.1:3110 .cache/phase-03/rigid-wrap/before
node scripts/capture-hoodie-wrap-reference.mjs http://127.0.0.1:3112 .cache/phase-03/rigid-wrap/production
python scripts/review-hoodie-wrap-reference.py .cache/phase-03/rigid-wrap/before .cache/phase-03/rigid-wrap/production docs/spikes/evidence/wrap-stickers-shapes/wrapping
npm test -- src/modules/design-studio/editor/rigid-edge-profile.test.ts src/modules/design-studio/editor/seam-mapping.test.ts src/modules/design-studio/editor/edge-profile.test.ts
npm run test:e2e -- e2e/design-studio-rigid-wrap.spec.ts
node scripts/measure-hoodie-wrap.mjs
```

Dense geometry tests measure local distances, handedness, signed area and duplicate ownership on both photographs. Browser checks cover the final native bitmap at DPR 1, 2 and 3 with zoom, independent width/height, rotation, both mirrors, opacity, transparency and the visible Front hood exclusion. The editor retains one canonical ID through linked selection, layer operations, undo and redo.

## Partition cost during editing

Both views, Layers and selection share the committed or transient projection. Pan and zoom reuse it. A moving source recalculates its partition once per published gesture frame. Unchanged triangles keep their mapped vertices. A neighboring boolean difference can be reused only when its entire ordered list of intersecting cutter polygons is identical. The optimized code produced byte-identical vertices and order across 180 paired frames with movement and rotation. A frame that covers the full registered extent also reuses its complete partition.

On the review host, the geometry-only p95 for moving V3 flank, sleeve and corner frames was 0.158 ms, 1.125 ms and 0.326 ms respectively. The 1450 × 1100 partial-cover case took 21.195 ms and produced 10 native paint patches. The legacy mapping took 2.552 ms there and produced 222 patches. An earlier V3 profile of the same case reached 49.291 ms before exact cut reuse. Fully covering artwork reused its entire partition at 0.001 ms p95. These are CPU geometry timings with four warmups and 18–150 samples per case. Canvas paint, compositing, machine load and display refresh also affect pointer-to-screen latency. Large, partially covering frames remain the most expensive case. [Benchmark readings](evidence/wrap-stickers-shapes/wrapping/geometry-performance.json)

## Compatibility and limits

Newly enabled wrapping writes `black-hoodie-edges-v3` to an existing document schema. Saved `black-hoodie-body-v1` and `black-hoodie-edges-v2` items render their recorded geometry on open. The Inspector explains that turning wrapping off and on upgrades that item. Both changes are undoable. Document IDs, dimensions, crops, fonts, source assets and user transforms survive that upgrade. Untouched old documents retain their earlier appearance.

The two photographs provide silhouette boundaries and front/back views. They lack physical pattern pieces, seam allowances and a calibrated three-dimensional surface. The central crown-to-hem route is creative continuation. Sloping and differently shaped cuts can leave a narrow gap or a finite unrepresentable area. Keeping a rigid local frame prevents stretching long source areas into shorter contacts. A very large design can exhaust the opposite surface. The Inspector reports that limit. A given contact never wraps into a third view or projects a derived fragment again.
