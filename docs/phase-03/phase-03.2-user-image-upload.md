# Phase 03.2 — user image import

The Upload section imports artwork into the current browser tab. The file picker accepts multiple images and desktop users can drop files onto the upload area. Import adds a library card. Add to design places an independent object on the side named in the collection. A user can place one source repeatedly on either side. Text, Shapes, Saved projects and production output retain their existing availability.

## Formats and budgets

The client accepts static PNG, JPEG (including progressive and EXIF-oriented JPEG), and static lossy or lossless WebP. PNG and WebP preserve alpha. Import checks the signature, bounded container structure, header dimensions, animation markers, decoder success and decoded dimensions. PNG chunks are bounds- and checksum-checked. Filenames and declared MIME types must agree with the verified format when supplied. Files without a suffix or declared MIME can be identified by signature. SVG, GIF, HEIC, TIFF, PDF and PSD are outside this policy. The browser never inserts file markup into the page or follows references inside those formats. [PNG format and animation chunks](https://www.w3.org/TR/png-3/) · [WebP RIFF container and bitstream](https://developers.google.com/speed/webp/docs/riff_container)

| Limit                 | Value                               | Reason                                                                                                                                                                                                                                |
| --------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encoded original      | 12 MiB per image                    | Bounds the file read and SHA-256 input.                                                                                                                                                                                               |
| Pixel count and edge  | 12 million pixels and 8192 px       | A full RGBA decode at the pixel cap occupies about 46 MiB. A 24 MP original alone would consume about 92 MiB before source bytes and canvas surfaces.                                                                                 |
| Session source budget | 96 MiB, 20 distinct sources         | Accounts for encoded bytes, an RGBA original and a bounded thumbnail allowance for every source still owned by the project. It is separate from the renderer's 4 Mi-pixel per-surface limit. Browser and GPU overhead vary by device. |
| Import batch          | Eight files, one decoding at a time | Bounds file references and keeps multiple full-size decode jobs off the same frame.                                                                                                                                                   |
| Thumbnail             | Up to 192 px per edge               | Transparent PNG derived once from the browser-oriented original. Library and Inspector use this image. The artwork canvas uses the original.                                                                                          |

The browser's image decoder determines native display orientation. The repository records its oriented dimensions and draws that same decoded image for the preview and artwork. Applying a second EXIF transform would rotate portrait photos twice. [HTML image decoding and intrinsic dimensions](https://html.spec.whatwg.org/multipage/embedded-content.html#the-img-element)

## Ownership and editing

`editor/upload-policy.ts` owns limits and container validation. `editor/upload-repository.ts` belongs to the project controller. It retains the original Blob, one reusable original URL and one thumbnail URL. SHA-256 identifies the exact original bytes. Two files with identical bytes share one source. Distinct encodings keep their own identities.

The existing v2 image shape holds the asset ID, crop in oriented original pixels and canonical transform. The manifest carries digest, size, format, pixel dimensions and local provenance. Import leaves history untouched. Explicit placement enters the same bounded history as catalog artwork. Layer changes, numeric transforms, selection, clipping, snapping, mirroring and wrapping use the existing controller and rendering path.

Placement starts at the center of the selected garment’s chest. If the artwork lies entirely beyond a viewport edge, the camera centers it on that axis at the current zoom. A partially visible placement keeps its camera position.

Removing a library card immediately hides it. Current objects and undo/redo entries retain the source until their last reference expires. A new history branch and bounded history eviction release unused sources. Disposal revokes both URLs and releases the decoded-cache entry. Cancelled and failed imports clean up any temporary allocations. Because the repository belongs to the Studio session, panel changes, locale changes, surface remounts, theme and view changes can reuse the source.

## Privacy, source rights and persistence

Processing takes place in browser memory. The application creates no request containing an imported original, filename or thumbnail. Project JSON, browser storage and command history contain no source bytes or temporary URLs. The session ends on refresh or tab closure. The Upload panel explains this and a native unload warning is enabled while the Studio owns uploaded assets. Same-tab Studio navigation can reuse the live project. Local provenance records who provided a source and confers no commercial print authorization.

The project retains the accepted bytes for future storage adapters. IndexedDB recovery, server upload, rights clearance and print calibration each require a separate implementation. No dependency was added for file parsing, thumbnail rendering or hashing.

## Browser and visual verification

The browser fixtures generate asymmetric transparent pixels and a JPEG with EXIF orientation 6. Tests sample the decoded thumbnail for transparent, partially transparent and opaque pixels. They also check the rotated JPEG's color order, compare the actual artwork canvas before edits and after Undo and surface reconstruction, and sample the opposite-side canvas after wrapping. Network events and browser storage are checked during import and placement. Browser Back and locale navigation retain images. Refresh starts a fresh project.

The desktop capture shows the file picker, original dimensions, an explicit placement action, two Layers thumbnails and the selected object's properties. The Arabic mobile capture shows the artwork, active toolbar and compact upload collection together. Original images, including their alpha, remain separate from thumbnails and garment masks. [Desktop upload and Inspector](../spikes/evidence/studio-refinement/desktop-upload.webp) · [Arabic mobile collection](../spikes/evidence/studio-refinement/mobile-upload-collection.webp)

The tested browser is Chromium. Physical phone file providers, Safari and Firefox decoding, native screen-reader navigation and real-device memory pressure require separate checks. A secure browser context (HTTPS or localhost) is required for SHA-256 hashing.
