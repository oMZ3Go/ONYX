# Black hoodie side seam preview

Saved objects using this original lower-flank profile retain its behavior. Newly enabled objects use the registered four-direction profile. [Black hoodie edge-wrap preview](hoodie-edge-wrap-preview.md)

The `black-hoodie-body-v1` mapping covers a 200-preview-pixel band on the lower torso of the catalog's black hoodie. The front image shows the hood opening and kangaroo pocket. The rear image shows the exterior of the hood over the back panel. The two views therefore pair the screen-left flank of either torso with the screen-right flank of its companion. This orientation and the common vertical coordinates are a provisional registration of the supplied artwork. The assets provide no sewing landmarks, material stretch model, supplier pattern or approved physical calibration.

## Registration measurements

The original Front and Back PNGs both measure 1774 × 887. At each native row, start at the center column and trace the contiguous run with 8-bit alpha at least 128. The table lists the left edge and right-exclusive edge of that torso run. The WebPs and responsive browser images use the same 2:1 registration. Source hashes and dimensions are recorded in the [asset evidence](evidence/editor-m2/source-assets.json).

| Original row | Front left | Front right | Back left | Back right |
| -----------: | ---------: | ----------: | --------: | ---------: |
|          560 |        581 |        1192 |       586 |       1188 |
|          610 |        581 |        1192 |       586 |       1187 |
|          660 |        583 |        1190 |       587 |       1187 |
|          710 |        584 |        1189 |       588 |       1186 |
|          760 |        587 |        1186 |       590 |       1183 |

Straight interpolation between the two end rows differs from the observed edge by at most 1.910 native pixels on the front and 1.925 on the back over all 201 measured rows. The smallest gap to a separate alpha run is 225 pixels on the front and 148 on the back. The 128-pixel outward strip fits within that gap on both sides. Restricting height to rows 560–760 leaves the sleeves and armpits above the mapping and the ribbed hem below it. Separate sleeve and cuff runs outside the 128-pixel corridor never generate a continuation. The focused unit test reads both original PNGs and checks all rows.

![Measured lower-torso registration on the two original views](evidence/editor-m2/advanced/seam-registration.webp)

## Projection and editing

For each source flank, intersect the artwork's transformed quadrilateral with its finite outward strip. Each surviving source point moves horizontally by the difference between the target and source seam coordinates evaluated at its own row. Its y coordinate and signed horizontal distance from the seam remain unchanged. Applying the edge pairing in reverse recovers the original point. This small affine shear accounts for the different slopes of the two silhouettes. Rotation, mirroring, scale and opacity come from the source artwork. The renderer samples its decoded original under this transform. The provisional preview preserves pixel registration without assigning garment dimensions.

With wrapping enabled, the source canvas cuts out the transferred piece and the other side paints it once. Areas outside either registered strip follow the ordinary source-side clipping preference. Clip to Hoodie applies its existing alpha mask to each complete side independently. An artwork can produce at most two fragments. The renderer reads only canonical source layers, so derived pieces cannot wrap again.

The only extra document field is optional `seamWrap` on a catalog artwork, with a registered mapping ID and the owning `sourceSide`. The absence of this field preserves ordinary behavior for old v2 documents and migrated v1 shells. Validation checks the owning side, garment, native coordinate space, catalog revision and both registered mockup references. Incoming fragments paint underneath destination-native layers, in their source side's back-to-front order. Locking, hiding, reordering, editing or deleting a source immediately updates its continuations and uses the existing source-side history.

Clicking a continuation or activating its linked entry in Layers selects the original artwork. In Both, the source becomes active. In a single-side view, the editor opens the source side. Drag and transform handles operate on that source, and Layers counts only canonical objects.

The production captures show the crown crossing the two opposing lower torso edges with each side acting as the source. [Both-view seam previews](evidence/editor-m2/advanced/seam-both.webp)
