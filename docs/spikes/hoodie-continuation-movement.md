# Hoodie continuation during movement

## What changed on screen

On the incoming V3 build, a 260 × 230 artwork moved one native pixel across the Back left flank. A portion of the design vanished from the opposite torso and a detached piece moved up the sleeve. On the Front right flank the same small movement replaced a triangular portion with most of a rectangle. The four neighboring poses were recorded on the actual Chromium canvas. The original garment pixels, zoom, library artwork, alpha, object size and destination camera stayed fixed. [Native flank comparison](evidence/studio-reconstruction/wrapping/flank-motion-comparison.webp) · [Both views in the browser](evidence/studio-reconstruction/wrapping/native-workspace-comparison.webp)

V3 first chose every contact its **whole object frame** touched. When a corner ceased touching the last edge, it switched to all nearby contacts. A small change at one corner could therefore reassign thousands of source samples far inside the frame. The expensive Boolean difference between all accepted triangles also ran during pointer movement. A centered sleeve ruler or a stationary crop could pass on either side of this discontinuity.

The original v2 chart problem was different. Its independently fitted scanlines sheared oblique sleeve detail by up to 101×. V3 restored a rotation/translation on each contact. Its defect was which contact acquired the pixels, even when every individual rotation and translation was correct. [Earlier native registration study](hoodie-rigid-wrap-registration.md)

## Choosing the mapping

| Alternative                                                | Result on the native registration and moving asymmetric fixture                                                                                                                                                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Piecewise scanline affine maps                             | Preserve area but can shear a line and stretch a circle. The independent sleeve rulers detected wrong source pixels with this mapping.                                                                                                       |
| One unconditional unfolded destination atlas               | Stable during movement. Pre-reserving all destinations let absent contacts consume fabric. Across the 1,404 Front poses it accepted 986,518 accumulated sample locations, compared with over 1.33 million in the source-partitioned mapping. |
| Paired rigid contacts selected by whole-frame intersection | Preserves distances within each contact. At the worst pose one pixel of movement changed 923 interior sample locations on a Front flank and 1,543 on a Back flank.                                                                           |
| Fixed source contact with local destination arbitration    | Every source sample has one potential physical receiver. Only actual overlap on that receiver permits occlusion. Independently sampled native pixels and the full-photo sweep exercise the production painter.                               |

For each paired contact, the map is `q = R(p − sourceAnchor) + targetAnchor`, where the angle of `R` is the difference of the two measured contact tangents. The determinant and both principal scales are one. Inverse sampling of the calibrated source paint provides the independent browser reference. The real editor can draw the same original through a rigid Konva group, keeping the shared image, shaped text and native vector pipeline.

## Ownership, clipping and cost

1. In native photo coordinates the authoring tool subtracts the source silhouette, intersects the opposite exterior and assigns each supported point to its closest valid source contact. At ties, neighboring contacts can fill within one 8px contact-sampling interval. This prevents a 3.9-square-pixel contour sliver from jumping from the side of the torso to a distant sleeve.
2. The authoring tool labels each resulting triangle with the set of higher-priority contacts that can physically cover its destination. Most triangles can reuse the V3 geometry. The compact atlas stores run-length mask assignments and replacement geometry only where a candidate boundary splits a triangle.
3. During an edit, only the original artwork frame and up to twelve corresponding four-corner receiver frames move. A higher-priority candidate occludes a point only if its current projected frame reaches that point. Contact selection stays independent of the size or position of the rest of the object. The resulting polygons feed both painting and linked selection. Other objects retain their meshes.
4. Object rotation, independent width/height, mirror, crop, opacity, text shaping, multiple vector inks and effects all remain source properties. Visibility and source-stack order are shared across the linked views. CSS applies each face's exterior-decoration mask after painting. Selection handles and editor guides belong to the separate overlay. The derived fragments never become input objects.

The atlas contains no textures or browser-built geometry history. Polygon decoding is lazy per face. Weak caches follow the lifetime of their source or transient geometry. A fully covering frame reuses the same complete partition. A paired Node CPU study records moving flank, sleeve, corner, oversized and fully covering workloads, with 18–150 samples and four warmups per case. On the 1450 × 1100 partial-cover sample, the final geometry used ten paint patches. CPU timings exclude raster painting and browser scheduling. [Paired measurements](evidence/studio-reconstruction/wrapping/geometry-cost.json)

The document stores `black-hoodie-edges-v4` on newly enabled objects. V1, V2 and V3 objects open with their own recorded mappings. Switching wrapping off and on applies V4 to that object. Undo restores the earlier revision and its original source asset, text or shape parameters.

## Reading the evidence

The full-photo sweep places the same numbered multicolor artwork at five offsets along each of twelve contacts, in both directions. It contains thin orthogonal rules, a diagonal, a transparent window, graded alpha, an arrow, text and round rings. Each upper image is the source and each lower image the receiver. The plates combine native browser artwork with the original photograph and its own registered decoration mask. Separate Both-view captures show the mounted browser surface. [Front to Back](evidence/studio-reconstruction/wrapping/front-contact-sweep.webp) · [Back to Front](evidence/studio-reconstruction/wrapping/back-contact-sweep.webp) · [Area and frame counts](evidence/studio-reconstruction/wrapping/native-motion.json)

The geometry sweep compares 2,808 pairs of poses that differ by one native pixel. It examines the same offset 5px sampling grid inside both frames. A reroute means that the point changed contact while present in both successive projections. A change in visibility alone can occur when competing material actually enters the same receiver pixel. The quantitative results include both effects. [Per-contact results](evidence/studio-reconstruction/wrapping/motion-geometry.json)

| Measured transition                                                                                    |        V3 |       V4 |
| ------------------------------------------------------------------------------------------------------ | --------: | -------: |
| Front source, corresponding Back photograph pixels changing between paint and transparency in one step |    38,454 |      330 |
| Back source, corresponding Front photograph pixels changing between paint and transparency in one step |    47,431 |      300 |
| Already-present grid samples changing contact across 1,404 Front and 1,404 Back comparisons            |     3,259 |        0 |
| Geometry-only p95, 1450 × 1100 partial-cover frame in the paired benchmark                             | 31.097 ms | 6.443 ms |

The unchanged source/target-mask transfer also preserves the deliberately mirrored mixed-script text and the two independently recolored sticker regions. The four corner samples show why the upper hood, opposite shoulder and hem can receive separate pieces of a sufficiently broad drawing. The source and receiver plates show both faces, including the Front interior exclusion. [All four corners in both directions](evidence/studio-reconstruction/wrapping/corner-receivers.webp) · [Ring, sticker and text](evidence/studio-reconstruction/wrapping/editable-receivers.webp)

The browser reference also checks independently measured garment landmarks. Flat interior comparisons exclude color boundaries within four native pixels of antialiased edges. Separate checks measure the radius of a real circle and its concentric stroke, a diagonal stroke's slope and thickness, and the asymmetric tips, notches and displaced shadow of a rotated and mirrored star. Image, text and sticker cases cover DPR 1–3. [Native movement and primitive tests](../../e2e/design-studio-wrapped-primitives.spec.ts) · [Image, text and sticker checks](../../e2e/design-studio-rigid-wrap.spec.ts)

## Manual acceptance

- Enable wrapping for a numbered image on the black hoodie and choose Both. Move it sideways, one arrow step at a time, across a straight flank and continue outward. The remaining torso markings should move continuously.
- Move the same image across a shoulder, cuff and underarm. Follow an asymmetric arrow from one photo to the other. It may rotate with the sleeve. Its handedness, cell order and proportions should stay recognizable.
- Cross the hood and hem corners in both directions. Look at the source and destination together. Material can reach more than one paired contact at a corner. Verify each piece follows its own local continuation on the next step.
- Try a ring, a stroked circle, a mirrored star with a colored shadow, a recolored sticker and mixed Arabic/English text. Zoom, pan, resize the panels, switch views and undo the edit. Check that the same original object and source properties remain selected.
- Toggle Clip to Hoodie at the front hood opening. The opening should hide the decoration when clipped. Artwork editing handles and guides should remain usable.

The mockups supply silhouettes, not sewing patterns. The lateral body connection is a plausible preview. Curved sleeves, the underside of a cuff and the armpit have different contours in the two photos. The fixed partition makes the choice at those junctions predictable. A large design extending into the gap between a sleeve and a torso can use both neighboring contacts. The crown-to-hem continuation is creative. Finite receiver area, the front hood opening and curved-edge mismatch can leave portions unavailable. Physical production registration and real-device touch performance require separate verification.

## Reproduction

Use the existing Node dependencies and the Python authoring dependencies documented in the registration study. Each browser origin below refers to the matching production build.

```sh
python scripts/hoodie-continuation-atlas.py
node scripts/measure-hoodie-wrap.mjs
node scripts/measure-hoodie-wrap.mjs --motion
node scripts/capture-hoodie-wrap-reference.mjs http://127.0.0.1:3112 .cache/hoodie-motion/before --motion
node scripts/capture-hoodie-wrap-reference.mjs http://127.0.0.1:3116 .cache/hoodie-motion/after --motion
python scripts/review-hoodie-wrap-motion.py .cache/hoodie-motion/before .cache/hoodie-motion/after docs/spikes/evidence/studio-reconstruction/wrapping
```
