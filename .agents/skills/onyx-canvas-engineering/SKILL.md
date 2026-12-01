---
name: onyx-canvas-engineering
description: Investigate or change ONYX canvas geometry and rendering, including Konva adaptation, transforms, clipping, wrapping, compositing, typography, shapes, camera, and edit history.
---

# ONYX canvas engineering

- Trace from the canonical object and command through `editor/coordinates.ts`, controller and history, then the Konva adapter in `src/modules/design-studio/`. Name each coordinate space and matrix direction. Canonical positions are registered preview pixels for the current uncalibrated garment. Keep locale, pan, zoom, and DPR out of stored transforms.
- Keep raster originals and canonical object IDs stable. Retain editable text, vector parameters, z-order, and visibility. Measure Arabic shaping with the actual font and mixed-direction string. Reuse shared vector paths and paint extents when adapting shapes for selection, stroke, or composites.
- Separate transient previews from committed commands. A completed gesture writes one meaningful history transaction. Test cancellation, pointer takeover, Undo/Redo, and side switching. Measure pan or zoom independently of object geometry.
- Separate backing resolution from composition geometry. Check DPR, adaptive resolution, alpha, clipping, and compositing order using real source images and transparent edges. Keep intermediate buffers and caches bounded and release unused image, URL, and canvas resources.
- For Wrap Across Edges or Clip to Hoodie, follow the [seam diagnostic workflow](references/seam-diagnostics.md) and use `onyx-visual-testing` for browser captures.
