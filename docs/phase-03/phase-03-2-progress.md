# Advanced editor refinements and portable projects

## Review checkpoint, December 5, 2026

The branch starts at `76540b96bd9c938045e8c1f0a8df6882d7b9a61e`, the published mobile workspace verified by Quality #20. The starting working tree contained a local change to `next.config.ts`. This record covers the first local review. The [December 5 release verification](saved-designs-release.md) continues from this checkpoint with the owner's updated mobile Add behavior, visual refinements and publication authorization.

## Local implementation

| Area                                  | Changes available for review                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A0 and A7, placement and recovery     | Reflect a selection around a registered horizontal or vertical hoodie axis, create a mirrored copy, preserve artwork orientation, copy to the other physical side, and bring a fully clipped selection back onto the garment. Each command has one history entry.                                           |
| A1, A6, A8 and A9, workspace controls | Native scrollbars use a narrow visible thumb and a wider input area. The additional-options menu groups switches separately from zoom. The Hand button exposes its active state. Floating controls use a restrained blur with an opaque fallback.                                                           |
| A2 through A5, creating artwork       | A validated upload opens in Preview before placement. Selected text exposes Ink and Effects. Draft formatting is available before adding text. Placing a shape activates Select and closes an unpinned mobile sheet.                                                                                        |
| B1 through B4, saved designs          | The Save button and Ctrl/Cmd+S write a named, editable project. Saved includes independent copies, rename, deletion, thumbnail pairs, modification times, import and export. An edit made while saving remains dirty. Two separate recovery slots retain committed edits across reloads.                    |
| C1 through C9, portable documents     | A versioned ZIP32 package contains the canonical v2 document, original sources, permitted font files and licenses, registered side images, isolated elements, vector and garment definitions, and checksums. Imports validate their contents before replacing a session and receive a new local project ID. |

The checked menu rows separate the marker from its label in LTR and RTL. The draft Text panel exposes font, size, color, recent inks, alignment, and the bold, italic and underline controls supported by the selected face. A fully clipped selected element has a direct move grip when its frame is reachable. Layers and the centering command recover objects whose frames are offscreen.

The editor retains canonical transforms in hoodie preview units. Selection, camera, transient gestures and workspace preferences stay outside the saved document. Media bytes have independent ownership and can be reused across named designs, drafts and undo operations. Saving a design, generating a thumbnail and exporting an archive run on their respective user actions. The recovery scheduler writes the committed state after a short pause.

A future authenticated repository can implement the existing save/load/revision contract. An order service would need an immutable accepted project, independent validation of the package, authorized access to its originals, and a separate record of rights and consent. Supplier print output would also need a physical pattern, size-specific panel registration, printable areas, resolution and calibrated color. The current 1774 × 887 registration describes the photographed black hoodie in preview pixels.

## Evidence

The owner confirmed permission on December 5 to redistribute the four current catalog PNG originals and the hoodie originals inside downloadable ONYX projects. This specific permission does not change their commercial-use fields. Review additional catalog entries individually.

Twenty baseline captures covered the ten requested viewport sizes in English/light and Arabic/dark. The published Saved section was a session-only placeholder. The initial Studio JS transfer for these cold navigations was 570,006 encoded bytes. On the local production candidate we captured the new gallery and naming dialog at all ten sizes in both languages and themes, for 80 captures. Long names fit without root overflow. The center of each of the 120 measured dialog actions hit the owning button. Save and Cancel also remained reachable in a 740 × 235 focused-input viewport. This simulates a reduced layout viewport. All mobile touch evidence was collected with desktop browser emulation. Hardware iPhone and Android touch input, their OS keyboards and human assistive-technology use remain manual checks. The local comparison gallery also opens with JavaScript disabled. It has a skip link, keyboard-operable disclosure sections, descriptions on all 23 images and relative asset paths. [Offline visual comparisons](../spikes/evidence/studio-projects/index.html)

During theme changes the old foreground and background could interpolate through similar luminance. The production fix applies the palette together. Browser color conversion and frame sampling measured a minimum library-heading contrast of 9.61:1 in dark mode and 9.67:1 in light mode. The minimum among six sampled roles was 4.91:1. The mobile Hand icon also retained its center within 0.02 CSS px at actual Chrome page zoom levels of 100%, 125% and 150%.

The fullscreen shape-creation regression reproduced with Pin off (sheet stayed open) and Pin on (Hand remained active). The two new touch journeys passed on the working development server after the shell started responding to successful shape placement. They verify preview cancellation, selected bounds, contextual controls, zoom and persisted fullscreen preference.

The placement unit and browser tests now cover two successive reflections, actual photographed sleeve landmarks, Both view, a source-pixel reference and recovery on touch. On Windows the isolated controller, placement and upload subset passed 45/45. The mobile scrollbar/menu subset passed 13/13. The native thumb now paints 4 CSS pixels inside its 10-pixel interaction area. At 4× Chromium CPU slowdown, the menu comparison measured the same 16.8 ms frame p95 with and without the final delayed 3-pixel blur.

Named designs and the two recovery slots use distinct IndexedDB records. Transactions update documents, digest references and previews atomically. Windows Chromium and Ubuntu Chromium/Firefox/WebKit passed the five storage fault/concurrency cases after replacing a native WebKit-incompatible Blob representation with ArrayBuffers. Draft writes wait for committed edits and omit thumbnails. Opening a project installs a fresh controller and empty history. The unload guard follows a dirty session across normal in-app navigation, and route departure flushes its recovery draft. Desktop and touch journeys exercised the gallery and file dialogs in production.

The first full npm audit found a low-severity development advisory in ESLint's transitive Minimatch 11.0.9. The lockfile now uses 11.0.10 within ESLint's existing range. Both the full dependency tree and the production tree returned zero audit findings after this change on Windows and Ubuntu. SHA-256 and byte counts matched all four catalogue images, 29 font faces and 16 registered garment, mask and license files. [Minimatch advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w)

The [downloadable example](../spikes/evidence/studio-projects/atelier-032.ox) contains five front layers and four back layers. Its bilingual text, Crown, recolored sticker, locked star, hidden proof, two wrapped uploads, and original resources can be inspected in any ZIP reader. Python independently checked all 55 ZIP members and all 54 data-file digests. The final file is 6,141,094 bytes with SHA-256 `bf7202c8f439b647eb8ec248d4707ce525970e195731211a82e563e70b78e125`. The desktop test reconstructed identical decoded PNGs in a clean context while requests for original assets were blocked. A separate Arabic touch test imported the sample, edited it and exported an independent copy. [Member inventory](../spikes/evidence/studio-projects/sample-inventory.json) · [Format and reader requirements](ox-format.md)

## Registered output verification

The front and back composite PNGs were reconstructed independently from the transparent artwork and garment originals. The tested masks admitted zero exterior painted pixels. On an 8-bit scale the largest difference was 0.50 in alpha and 1.29 in premultiplied color. These are measured errors for the evidence design. The checks also sample known uploaded colors on the receiving flank, overlap two transparent inks, inspect outline and shadow pixels on Arabic glyphs, and compare decoded RGBA at different pixel ratios. An off-fabric selection grip is hidden only when collecting artwork-only comparison images. Separate pointer tests exercise the visible grip. [Geometry and extraction](hoodie-placement-and-rendering.md)

A targeted Ubuntu WebKit run reproduced two issues absent from Chromium. Percentage centering displaced the scene by 0.664 CSS px at 600% zoom. Registered scene dimensions now keep the camera anchored to the actual viewport center. A stale tab also decoded images for more than eight seconds before detecting a save conflict. The preflight now reads the saved version before rendering. The atomic commit still checks again. WebKit passed both language-specific zoom cases and the stale-save-and-fork case on the corrected build.

## Interactive performance

Windows production Chromium ran the complete user workflow once per configuration. The desktop viewport was 1440 × 900. The touch viewport was 390 × 844 with 4× renderer CPU throttling. Both used DPR 1. The figures measure native input through visible completion. Repeated open and save values are medians of three cycles. [Measurement method, raw samples and memory](../spikes/evidence/studio-projects/performance.json)

| Operation                                 |  Desktop | Throttled touch viewport |
| ----------------------------------------- | -------: | -----------------------: |
| Import nine layers into a clean profile   |   458 ms |                 1,899 ms |
| First named save with both thumbnails     |   783 ms |                 1,135 ms |
| Save the unchanged project                |    76 ms |                   309 ms |
| Reopen the saved project                  |   109 ms |                   830 ms |
| Export the nine-layer package             |   710 ms |                 4,923 ms |
| Duplicate a layer, median of 24 commands  |    12 ms |                   119 ms |
| Mirror a layer                            |    60 ms |                   381 ms |
| Save 34 layers and a 6.73 MB PNG original |   293 ms |                 1,499 ms |
| Open that larger project                  |   347 ms |                 1,912 ms |
| Export its 13.64 MB package               | 1,708 ms |                 8,947 ms |

Before thumbnail reuse, the three unchanged desktop saves took a median of 2,215 ms. In a separate phase trace the two PNG encoding callbacks each took about one second, compared with 9–13 ms in the IndexedDB write transaction. Camera-only saves now preserve both verified previews. Saving changed artwork regenerates them. The cold route transferred 587,437 encoded JavaScript bytes, up 17,431 bytes (3.06%) from the published baseline. Cumulative transfers were 598,422 bytes after import and 605,132 after export.

Peak sampled JavaScript heap was 143.7 MiB on desktop and 140.2 MiB with throttling. These figures exclude native raster allocations, GPU memory and total process memory. Across twelve keyboard nudges, median frame interval was 16.7 ms in both runs. The 95th percentile reached 16.8 ms on desktop and 133.4 ms on the throttled viewport.

## Owner review

1. On a phone, enable the first three options in the canvas tools menu. Switch between Hand and Select. Open Shapes, choose a ring, preview it, and add it with Pin off and on.
2. Import a transparent image and close its preview. Reopen it from Upload and explicitly add it. Add Arabic and English text with different styles, select it, then collapse its Ink and Effects section while editing.
3. Move artwork onto one sleeve. Open Hoodie placement, create a mirrored copy and copy it to the other side. Undo each command. Select an entirely clipped object through Layers and bring it back to the hoodie.
4. Save under an Arabic name, reload the Studio, and open the design from Saved. Move an element, then undo it. Compare the save indicator with the state after camera or panel changes.
5. Export an ONYX project from Saved and import it in a separate browser profile. Open both sides, edit text, recolor a sticker and save independently. Extract its artwork PNGs and compare each over its corresponding hoodie original.
6. Edit a saved project and wait for a recovery draft. Reload, inspect Saved, recover the draft, then compare its edit with the last manually saved version. Clearing site data can remove all browser-local copies.

The [storage architecture](../architecture/browser-design-storage.md) and [placement and rendering notes](hoodie-placement-and-rendering.md) explain the contracts exercised by these checks.
