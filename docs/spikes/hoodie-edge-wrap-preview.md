# Black hoodie edge-wrap preview

This document records the saved `black-hoodie-edges-v2` mapping. Newly enabled wrapping uses the [rigid paired-contact registration](hoodie-rigid-wrap-registration.md).

**Wrap Across Edges** links a catalog artwork or uploaded image on one black hoodie view to the opposite view. Crossing a registered boundary reveals the matching part of the same source image. Left and right torso flanks approximate the physical side pairing. The shoulder, cuff, hood and hem routes are creative preview correspondences. Production placement requires garment patterns, supplier print areas and physical calibration. [English and Arabic previews](evidence/studio-refinement/edge-wrap.webp)

## Missing fragments in the previous build

The earlier profile intersected the artwork frame with two horizontal-transfer strips at native rows 560–760, each 128 preview pixels deep. Anything crossing the hood, hem, sleeves outside the band or a corner beyond the strips had no target. The ordinary source-side hoodie mask then concealed the unmapped overflow. Switching off Clip to Hoodie exposed it on the source. The project still contained the complete original asset and transform.

The comparison used the same 320-pixel-wide asymmetric four-color fixture, with an L in the red quadrant and a dot in the gold quadrant, in Both view. The Back owned the artwork in every row. The numbers below count destination backing pixels above the diagnostic alpha and color thresholds. They depend on camera scale. [Thresholds, coordinates, complete color counts and profile measurements](evidence/studio-refinement/edge-wrap.json)

| Back artwork center                  | Previous destination | Updated destination            |
| ------------------------------------ | -------------------- | ------------------------------ |
| Hood, (887, 20)                      | No colored pixels    | 684 red and 690 green          |
| Hem, (887, 857)                      | No colored pixels    | 436 blue and 428 gold          |
| Lower corner, (620, 795)             | 448 red              | 571 red, 294 blue and 176 gold |
| Above the old flank band, (586, 505) | 412 blue             | 664 blue and 5 red             |

During implementation, two solid gold reference pixels read alpha 192 and 206. Independent antialiasing of adjacent affine clip paths left narrow translucent lines inside solid regions. The destination painter now assigns each backing-pixel center to its registered polygon using half-open scanline spans. The bitmap is still sampled with its ordinary transform, crop, interpolation and alpha. The opacity, transparent-window and opaque-interior browser assertions exercise this distinction.

## Profile construction

The generator checks the SHA-256 of the two 1774 × 887 originals, reads their alpha channels and finds the largest outer contour at alpha 128. A 1.25-pixel contour simplification and pixel-edge correction produce 78 vertices for Front and 82 for Back. The two silhouettes have different sleeve lengths and cuff positions. Each surface has its own outline and each direction its own mapping.

1. Scan native rows for lateral routes and columns for upper/lower routes. Identify separate occupied runs at least six pixels wide. Pair corresponding run centers after reversing horizontal position for row matching. Column matching preserves horizontal position. Limit the overlap search to an 18-pixel registration margin.
2. Split the measured boundaries at topology changes and wherever a straight segment would miss a boundary by more than 1.5 preview pixels. A row map translates each source point horizontally according to its row. A column map translates it vertically according to its column. Both preserve signed distances and have determinant one. The artwork's own rotation, independent dimensions and flip flags determine its orientation.
3. Bound each candidate strip by the available source gap and destination run depth. Intersect the transferred area with the destination silhouette and the complement of the source silhouette. Reserve the established lower torso flank first, then assign nearer edge bands before farther ones. Resolve ties in stable authoring order. Once allocated on either face, an area is unavailable to later routes. A corner can therefore contribute to multiple families without blindly duplicating its pixels.
4. Triangulate the accepted polygons and encode shared vertices to 0.0001 preview pixels. The generated profile contains 290 Front and 285 Back affine maps. The summed triangle areas exceed their source unions by 0.106 and 0.086 square pixels respectively. The corresponding destination discrepancies are 0.376 and 0.360 square pixels across the complete profiles.

To regenerate the profile, install the authoring versions recorded in the measurements and run `python scripts/hoodie-edge-profile.py` from the checkout with the project dependencies installed. This regenerates the static JSON used by the Studio. Its coordinates are decoded and cached when a side first needs the wrap mesh. The PNG analysis and polygon operations run only during authoring. The original images retain their existing bytes. [Generator](../../scripts/hoodie-edge-profile.py), [source hashes and alpha measurements](evidence/editor-m2/source-assets.json)

## Document and interaction behavior

A newly enabled object carries the optional `seamWrap` field with mapping `black-hoodie-edges-v2` and the owning side. An omitted field leaves wrapping off. V1 migrations and v2 documents keep their existing geometry. A saved `black-hoodie-body-v1` object continues to use the original lower-flank mapping. Its Inspector explains how to adopt the newer profile by turning wrap off and on. Registration also checks the product, variant, catalog revision, both native dimensions and both mockup references. Other garments require their own measured profile.

The renderer intersects the current source-frame quadrilateral with nearby registered triangles, with at most four directional fragment groups. It renders incoming fragments below native destination objects and in source-side layer order. Only native objects supply projections. Changes to the source transform, opacity, visibility, lock, order and history update the same logical item. Imported images retain the original upload ID and crop through serialization. When a local bitmap is unavailable, the normal upload-resolution rules apply.

Clip to Hoodie applies its existing source-alpha mask independently on each view. With clipping off, the editor removes the transferred region from the source and keeps the remaining source extent visible. An oversized or distant frame can exceed the available destination surface. The Inspector reports this from the frame’s covered area and preserves its original dimensions. Transparent pixels participate in frame geometry and retain their source transparency.

The canvas marker and Layers badge expose the same localized status. The contextual toolbar and Inspector operate the same undoable command. Lock remains available in Layers and Inspector. A hit on a continuation or its linked Layers entry selects the source, including when one logical continuation has several disconnected shapes. RTL changes the interface order while preserving the garment's physical coordinates.

## Optional garment outline

Show Hoodie Outline draws the corresponding static contour over each native garment plane. The overlay follows the same camera transform, uses a zoom-compensated stroke and accepts no pointer events. Its workspace preference starts off and stays independent of clipping, document revisions and Undo. The browser checks both sides individually, Both view, Fit, zoom, pan and fullscreen. [Dark and light outlines](evidence/studio-refinement/hoodie-outline.webp)
