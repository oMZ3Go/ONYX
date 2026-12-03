# Mobile workspace visual review

The matched captures use production Chromium 156.0.8078.4 on Windows. They compare the December 2 owner-review build `bfX1Y_Qvjt_EcjdBr6tGJ` with `eNhzXTb_BaSGVrk80beVy`. Each comparison starts in a fresh session with the same viewport, device pixel ratio, content, language and theme.

## Workspace and motion

At the wireframe's 518 × 878 size, selecting Text leaves the hoodie centered above the toolbar, then the selected-tab header and its controls. The garment grows from 337 × 168.5 to 494 × 247 CSS pixels. Closing the tab restores the workflow footer. [Mobile comparison](mobile-comparison.webp)

The 9.64-second, normal-speed recording follows a touch user opening Text, pinning it, entering fullscreen, switching to Shapes & Stickers, restoring the panel, closing it and switching the garment to Front. [Watch the interaction](mobile-interaction.webm)

The first contact sheet shows the empty workspace, both navigation menus, all six editing tabs, pinning and the fullscreen tab switcher. The second shows the switched panel, view and tool menus, object commands, restored footer, scrollbar states, Arabic, light mode and constrained screens. [Navigation and panels](mobile-panels.webp) · [Commands and responsive states](mobile-commands.webp)

The two scrollbar frames use the same native scroll offset of 56 CSS pixels. The thumb occupies four visible pixel columns for 106 rows during scrolling and disappears at rest. The scroll area's captured bounds stay at 334 × 206 CSS pixels.

## Desktop preservation

The workspace, selected crown and Arrange Workspace were captured at each desktop size. The garment, viewport, canvas, library, inspector, toolbar and footer retain their measured bounds in all twelve pairs. Exact RGB comparisons of the original PNGs gave the following changed-pixel counts. The largest difference affected less than 0.048% of its frame. Inspection at native size and enlarged crops showed minor raster differences along edges and the canvas background. [1440 × 900 comparison](desktop-comparison.webp)

| Viewport    | Workspace | Selection | Arrange Workspace |
| ----------- | --------: | --------: | ----------------: |
| 1024 × 640  |         6 |         0 |                 0 |
| 1366 × 768  |       134 |        33 |                27 |
| 1440 × 900  |        81 |        30 |                30 |
| 1920 × 1080 |       983 |       899 |               772 |

The local gallery at `.cache/mobile-navigation/review.html` links the full-resolution states, matched frames and measurements for all fifteen profiles. These are emulated touch and desktop browser captures.

The final Windows build `yBDjx7a2yLzXrW65IoRbW` defers canvas backing-store resizing during panel motion. Six fresh matched captures checked the closed workspace, Text, fullscreen Text, artwork selected in Arabic landscape, desktop and desktop with a selection. All measured bounds and settled backing-store dimensions matched the accepted build. The closed and fullscreen phone frames were pixel-identical. The other frames differed by 6–64 pixels each, with a maximum channel difference of 7/255. The local measurements are in `.cache/mobile-navigation/spot-check8/results.json`.
