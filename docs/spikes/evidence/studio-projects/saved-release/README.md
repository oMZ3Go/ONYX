# Saved designs visual verification

Open the [offline comparison gallery](index.html) for the prior and revised libraries, Arabic Save as dialog, short landscape card, fullscreen phone panel, management menu, first save, recovery, transfers and errors. The 14 images come from actual browser screenshots. The offline check opened all three disclosures with the keyboard, decoded every image with its alternative text present, made zero network requests and found zero horizontal overflow at 320 CSS pixels.

The visual fixture was the same local two-sided Atelier design in both builds. Its .ox SHA-256 begins with `bf7202c8f439b647`. The English and Arabic names were set through the normal Save dialog, including the long Arabic name visible in the gallery. The compact card alternative was rendered with the same project in the same desktop rail.

## Responsive checks

Windows production Chromium covered English and Arabic in both themes at 320 × 568, 375 × 667, 390 × 844, 430 × 932, 667 × 375, 740 × 360, 768 × 1024, 1024 × 640, 1180 × 820, 1366 × 768, 1440 × 900 and 1920 × 1080. All 48 visible card names fit, and the document had zero horizontal overflow. All 144 dialog buttons measured at least 44 × 44 CSS pixels in the touch contexts and owned their center hit positions.

At 667 × 375 the single card occupied 120 CSS pixels vertically in English and 141 in Arabic. The name and Open control fit alongside the two previews. Native Chrome at 125% browser zoom produced a 1010 × 659 CSS-pixel viewport, DPR 1.25 and visual viewport scale 1. The Arabic card name fit, Open owned its center, and all three dialog buttons owned their centers. The Arabic virtual keyboard check used a 740 × 235 resized viewport with touch emulation. Physical phones and software keyboards were unavailable for these measurements.

The Saved browser tests exercised cached 384 × 192 front and back Blob images. The library read the preview store and made zero reads of project documents or full-resolution binary assets during browsing.

## Interaction times

Eight measured cycles followed a warm-up cycle for each production build. Baseline and candidate alternated order on the same host with the same local project, normal motion, and a foreground Chromium page. Timings start at DOM button activation. Shelf opening ends with decoded stored previews and a subsequent animation frame. Dialog opening ends on a frame after the name field appears. Closing includes the last frame after the surface disappears.

| Operation     | Baseline desktop | Candidate desktop | Baseline phone | Candidate phone |
| ------------- | ---------------: | ----------------: | -------------: | --------------: |
| Open Saved    |          45.5 ms |           41.5 ms |       124.5 ms |          136 ms |
| Close Saved   |          13.5 ms |             15 ms |         335 ms |        350.5 ms |
| Open Save as  |          26.5 ms |           26.5 ms |        82.5 ms |        126.5 ms |
| Close Save as |           253 ms |            251 ms |       280.5 ms |          307 ms |

Desktop used 1440 × 900. Phone used 390 × 844 with a fourfold CPU slowdown. The phone Save as dialog added 44 ms to its median opening time while showing the source garment previews and local storage details. Earlier sequential trials during concurrent build and browser work showed larger and more variable times.

[Release verification](../../../../phase-03/saved-designs-release.md) · [Hoodie placement comparisons](../../../../phase-03/hoodie-placement-and-rendering.md)
