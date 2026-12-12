# Hoodie placement and registered image exports

## Placement in the Studio

Open **Hoodie placement** from Element properties or the selection toolbar. On touch layouts it is in **More actions**. Under **Mirror selection**, select **Left ↔ right** or **Top ↔ bottom** to move the originals immediately. The same two directions under **Create mirrored copy** add independent layers. Select **Keep artwork orientation** before either action for readable words or logos. The local flip buttons in Element properties reverse artwork around its own center.

Each black hoodie side has a 1774 × 887 preview-pixel registration. The origin is the upper left, x increases rightward, and y increases downward. The torso midline is x = 887. The visible silhouette's vertical midpoint is y = 443 on Front and y = 442 on Back. Reflection uses the chosen registered axis for each object in the selection. It also reverses the rotation and toggles the corresponding local flip, so every source pixel of a rotated, nonuniformly sized object follows the reflected geometry. With **Keep artwork orientation**, only the centers move. Both directions work in either interface language.

**Copy to front** and **Copy to back** place artwork on the same side of the wearer. These copies preserve the artwork's intrinsic orientation, dimensions, rotation and effects. The garment turns over, so a sleeve on the displayed left corresponds to a sleeve on the displayed right. The central torso uses each side's registered center. Sleeve placement uses paired forearm and cuff landmarks sampled from the original PNGs. The renderer interpolates between landmarks and preserves the vertical distance from the local sleeve centerline. This compensates for the different sleeve slopes in the two photographs.

The command copies only selected logical objects, in their original stacking order. Each copy receives a new ID and can reuse the original image asset. A wrapped copy owns its new source side. The same wrapping profile regenerates its derived paint. Mixed selections containing hidden or locked elements cannot be reflected or copied through these actions. Undo and Redo apply to the entire command.

In Select mode, click, tap or drag at the logical position of a completely off-fabric element. Its selected outline, move grip and contextual controls appear even when its artwork is fully clipped. The rotated frame follows the canvas camera. Its central editing area is capped at 176 CSS pixels along each local axis so a large invisible element still leaves space for panning. Visible registered hits take priority. Overlapping off-fabric frames follow layer order. Hidden and locked elements are excluded from direct editing.

The hit check uses the native silhouette triangles and the convex front neckline. The results are cached per committed transform and garment side. Historical transforms can be reclaimed with their documents. Hand mode pans across the object. **Layers** can also select off-fabric artwork. For artwork beyond the viewport, select the layer and use **Hoodie placement → Bring to hoodie center**. Use **Fit** to see the whole hoodie after panning or zooming. Hit targets and selection aids belong only to the editor.

## Phase 03.3 garment regions

Choose **Hoodie placement** and **Show on** in a preview or a creation panel before adding artwork, uploads, text, shapes or stickers. The color and shape controls retain their drafts while the part picker is open. Preview uses the same dialog to switch between the two views. The miniature updates on selection. Picking displays the material and current visible artwork with a separate interactive overlay. The camera and object gestures stay outside the active dialog. Apply accepts a single choice. Escape and Cancel restore the previous choice and focus.

The first placement on a named part uses the interior anchor of the actual cut. Object insertion, part and transform form a single history entry. Changing **Show on** later preserves position, dimensions, orientation and opacity. **Move into selected area** moves the center to the interior anchor on request. The anchor comes from a largest filled square sampled on a two-preview-pixel grid. It remains inside the registered material even for a concave sleeve or hood. A large object can extend beyond its destination.

The display masks and cuts use the original 1774 × 887 coordinate space. `scripts/derive-vector-hoodie.py` subtracts overlying cuts and the physical opening before computing unions. It produces `hoodie-regions.json` separately from the original registration used by older archives. The front Torso includes the visible lining strips and excludes the pocket. The Hood combines both outer panels and the front crown. The back Hood covers the corresponding outer panels and occludes the torso. Anatomical sides stay fixed as the interface direction changes. Wrap uses both outer hood charts and the homologous crown rim for Hood. The final destination mask clips the transferred artwork.

| Customer choice | New stored key | Original masks retained on earlier layers             |
| --------------- | -------------- | ----------------------------------------------------- |
| Torso           | `torso-full`   | `torso`, `hood-lining`                                |
| Hood            | `hood`         | `hood-wearer-left`, `hood-wearer-right`, `hood-crown` |

Original masks stay valid on the faces where they existed. The selector displays the logical group with **Original cut** for an old assignment. Reopening, exporting and duplicating keep the original mask. Choosing the new logical group explicitly expands the cut in one undoable command. Old front-only cuts still require a destination when copied to the back. The two sleeves, two cuffs, waistband and front pocket keep their previous keys. Entire hoodie has no part key.

### Recovering a selection outside its part

The earlier browser layer clipped the selected element's only movement target to its material and suppressed the independent move grip for every named part. On the captured 1440 × 900 baseline, dragging Crown from the pocket center (859, 685) to (859, 197.15) and releasing left a selection outline without an interactive center. The reverse drag left the transform unchanged.

The selection now has its own draggable grip when its committed oriented frame no longer intersects its target. The test uses row spans of the registered path and caches results by path and transform. An active drag retains pointer capture on the stable editor surface. The grip remains outside the garment and part hit clips, even with Clip to Hoodie disabled. Unselected part-restricted layers expose no additional fallback hit area. Select such a layer through **Layers**. Hidden or locked layers require showing or unlocking first. Selection chrome is absent from the model, thumbnails and export.

## December 5 placement verification

The previous placement dialog used its two direction buttons to set a preference. Clicking either button alone left the document, visible garment and history unchanged. Its separate command button already reflected the asymmetric numbered image accurately. The revised dialog dispatches the full operation from each directional button. The existing registered transform remains the source of the result. The previous fully clipped element at (400, 150) had only a masked hit target after deselection. Ordinary pointer input at that location now selects it.

Ubuntu Firefox exposed a second hit-test issue in the first production candidate. Outside the capped editing area, the browser could hit a 2800-unit-wide object through its SVG-clipped parent. The pointer began an artwork drag and the camera stayed at x = 0. Toggling overflow containment on that parent in the browser switched the same off-fabric position between the ordinary object button and the exposed viewport. The registered hit layer now clips its overflow as well as its silhouette. The independent recovery targets still occupy their own layer.

| Production browser capture    | Starting state                                                                                                              | Result                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Placement controls            | [Direction selector and separate command](../spikes/evidence/studio-projects/placement/before-controls.webp)                | [Immediate operations with axes and hoodie icons](../spikes/evidence/studio-projects/placement/after-controls.webp)        |
| Horizontal reflection on Back | [Right sleeve, center (1454, 518)](../spikes/evidence/studio-projects/placement/horizontal-before.webp)                     | [Left sleeve, center (320, 518)](../spikes/evidence/studio-projects/placement/horizontal-after.webp)                       |
| Vertical reflection on Back   | [Above center, (887, 266)](../spikes/evidence/studio-projects/placement/vertical-before.webp)                               | [Below center, (887, 618)](../spikes/evidence/studio-projects/placement/vertical-after.webp)                               |
| Completely clipped upload     | [Click in the baseline build leaves the layer deselected](../spikes/evidence/studio-projects/placement/clipped-before.webp) | [The same point selects the upload and exposes its frame](../spikes/evidence/studio-projects/placement/clipped-after.webp) |
| Arabic touch layout           | [Direct tap exposes the clipped frame](../spikes/evidence/studio-projects/placement/ar-selected.webp)                       | [Localized direction and copy actions](../spikes/evidence/studio-projects/placement/ar-controls.webp)                      |

The independent pixel test uses a 158 × 98 nonuniform frame at 17°. It rotates three opaque source landmarks from the numbered PNG into garment coordinates, reflects those positions about x = 887 or y = 442, and samples the actual composited hoodie screenshot. Each primary-color channel matched within eight levels on the 0–255 scale before reflection, after reflection and after applying the operation twice. The fixture also verifies exact dimensions, rotation, flip flags, history and Undo/Redo. Additional browser journeys cover actual mouse and touch input, the front neckline, partial clipping, overlapping layers, hidden and locked objects, Both view, offscreen recovery, fullscreen zoom, the central hit-area limit and empty-space panning.

Windows Chromium 156.0.8078.4 exercised five native inputs per operation on the production preview. The median time from pointer-down through a painted selection was 34.9 ms at 1440 × 900. A mirror operation took 36.6 ms. On an emulated 390 × 844 Arabic touch viewport with 4× CPU throttling, the corresponding medians were 161.6 ms and 193.9 ms. The probe observed the document or selection change and then waited for two animation-frame callbacks. These measurements include input dispatch, presentation and frame scheduling on that workstation.

## Rendered files

| Output                                            | Contents                                                                                                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `artwork/front.png`, `artwork/back.png`           | Transparent full-side registered artwork, including visible native and transferred paint.                                                                      |
| `previews/front.png`, `previews/back.png`         | The artwork composited over its original registered hoodie.                                                                                                    |
| `previews/thumbnail.png`                          | The front and back previews arranged side by side.                                                                                                             |
| Each element's `rendered.png` and `element.json`  | Isolated unclipped logical object with its full transform, appearance, source-side registration and layer index. Hidden objects still have an isolated render. |
| Each wrapped element's `front.png` and `back.png` | Its visible contribution on each registered surface, isolated from the other objects. A hidden or fully clipped contribution is transparent.                   |

Production-package images use the registered decoration mask on both sides, including the front hood opening. The temporary **Clip to Hoodie** control affects editing. Saved and exported sources retain the unmasked editable design. Front and Back images use the entire original preview registration; the camera, panel layout, pixel ratio, theme, guides and selection have no role in the export.

Incoming wrap fragments paint below the destination's own layers, following their source-side order. The source remainder excludes transferred regions. The same registered edge ownership, source geometry, text shaping, stroke, shadow, opacity and vector paths feed both editing and export. Opening the artwork PNG at (0, 0) over its registered garment reconstructs its preview. Every text face and original raster must resolve successfully before the relevant output is encoded.

Element metadata records the isolated PNG's dimensions, upper-left document origin and pixels per preview unit. Map a pixel center to the document by adding `(pixel + 0.5) / pixelsPerUnit` to the origin. The rotated, effect-padded frame has an additional one-unit antialiasing margin. Typical elements export at one pixel per preview unit. Very large individual frames scale uniformly to a 4096-pixel edge and approximately four million pixels. The full-side images retain their native registration. The package preserves the editable coordinates and original image bytes independently of these render bounds.

The renderer processes output canvases sequentially and explicitly releases them. Decoded artwork has a twelve-million-pixel cache budget per render job. The archive preparation stops if generated images exceed 192 MiB. Placement examples in the browser tests use an eight-by-four-pixel source to check alpha, orientation, interpolation and registration. Enlarging such a source retains its original limited detail. Supplier dimensions, textile deformation, physical wrap seams and print DPI require a separate approved calibration.

## Review

1. Place a small Crown on one sleeve and rotate it. Create a horizontal mirrored copy. Inspect the pointed ends of the crowns to check the direction of the reflection.
2. On Both view, copy one crown to the opposite side. Confirm the same anatomical sleeve receives the copy and the crown keeps its reading direction. Undo once to remove the copy.
3. With clipping enabled, move a selected design above a sleeve, then deselect it. Drag it directly back to the fabric. Repeat using Layers and the center grip, then check the centering command with an offscreen element.
4. For a saved design with overlapping translucent objects and wrapped artwork, extract the side PNGs. Composite an artwork PNG over its registered hoodie at the original dimensions. Compare against the matching preview and inspect the isolated element PNG with its origin metadata.
