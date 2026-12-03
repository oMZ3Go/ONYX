# Mobile Studio interaction performance

## Measurement

The December 3 comparison used two production builds on the same Windows machine. The December 2 Studio ran on port 3114. The redesigned Studio ran on port 3135 with Next build ID `eNhzXTb_BaSGVrk80beVy`. Each run used a fresh Chromium 156.0.8078.4 context, a 390 × 844 CSS-pixel viewport, DPR 1, English, dark theme, touch input and normal motion. Chrome DevTools Protocol applied 1× or 4× CPU throttling. A second back-to-back 4× pair checked run-to-run variation.

The probe recorded intervals between animation-frame callbacks throughout the actions, including menu animations and browser automation waits. It verified scroll positions, selected views, camera movement, object transforms and edit history. Each run finished with eleven undo entries and zero captured page or request errors.

## Frame intervals

Each pair gives the baseline and redesigned 95th-percentile frame interval in milliseconds. The median was 16.7 ms in every phase across all six runs.

| Interaction                           |   Repetitions | 1× before → after | 4× before → after | 4× repeat before → after |
| ------------------------------------- | ------------: | ----------------: | ----------------: | -----------------------: |
| Open and close library navigation     |      4 cycles |       16.8 → 16.7 |       83.4 → 16.8 |              50.0 → 16.8 |
| Switch between Text and Properties    |    8 switches |       49.9 → 33.4 |      100.1 → 50.0 |             116.7 → 33.4 |
| Expand the panel and return           | 4 transitions |       33.4 → 33.4 |       83.3 → 66.7 |              66.7 → 33.4 |
| Scroll the sticker list natively      |      4 swipes |       16.8 → 16.8 |      183.4 → 33.3 |              33.4 → 33.3 |
| Duplicate and delete selected artwork |    6 commands |       16.7 → 16.7 |       66.6 → 16.7 |              33.4 → 16.7 |
| Drag the original crown               |       4 drags |       16.7 → 16.7 |       66.7 → 16.7 |              33.4 → 50.0 |
| Pan using Hand                        |       4 drags |       16.7 → 16.7 |       16.8 → 16.8 |              16.7 → 16.7 |
| Select Both, Front and Back           |  6 selections |       33.3 → 16.8 |      100.1 → 33.3 |              33.3 → 16.8 |

The old library button opened the sheet immediately. Its replacement opens a dropdown. The former expansion resized the sheet and canvas, while the new action covers the application viewport. The adjacent-view sequence took 1.41 s before and 2.63 s after at 1×. It used six taps on the cycling control and twelve with explicit menu choices. This elapsed time includes Playwright actionability checks. The direct selector also allows Front → Both without rendering an intermediate Back view.

The longest frame interval in the first 4× baseline scroll was 1,383 ms. The baseline repeat peaked at 67 ms there. The candidate reached 233 ms while switching tabs and 200 ms during contextual commands and view selection in its first 4× run. Those three phases peaked at 67, 17 and 33 ms respectively on repeat. Object drag remained variable at 4×. These samples expose occasional visible pauses and do not establish a sustained frame rate or touch-to-display latency on a physical phone.

## Canvas, camera and memory

A separate selected-crown run measured the visible garment and the canvas backing dimensions after each transition. Opening the new menu left the garment at its exact screen position. Opening the selected tab moved the garment vertically to center it above the toolbar, preserving the 366 × 183 CSS-pixel image, 366 × 183 backing store, 100% zoom, zero pan, artwork transform and edit history. Entering panel fullscreen, returning to the sheet and closing it produced zero canvas width or height assignments. Production screenshots showed the crown and its handles at the same scale before and after the sheet opened, and the fullscreen content covered the complete display.

The old closed and docked garment measured 256 × 128 at the same viewport. Its expanded sheet changed the backing store to 264 × 132 and reversing it restored the earlier dimensions. In the timed journeys the old tab switches made seven or eight width writes and the same number of height writes. The new tab switches and fullscreen transitions made zero. Neither build created a new canvas or changed its backing dimensions during object drags or camera pans.

Additional selected-crown checks at 320 × 568 and 844 × 390 also recorded zero backing writes when entering or leaving fullscreen. At 844 × 390, available height limited the image to 160 × 80 with the new bottom sheet open, compared with 110 × 55 previously. The initial production candidate still made 21 width and 21 height assignments during one open/close cycle, compared with 28 of each in the baseline.

This finding led to a targeted change after the timed runs. While the compact grid animates, the renderer scales the existing garment bitmap. At the end of the transition it restores pixel density using the established column-resize mechanism. Final Windows and Ubuntu production checks recorded one width and one height assignment on opening, and another pair on closing. The entire cycle went from 21 writes per dimension to two. Opening the menu alone caused zero backing writes and zero scene clears. The tests also verified native transition reversal, portrait rotation, final pixel density and a byte-identical artwork bitmap on returning to the original layout. The focused bitmap and English/Arabic fullscreen journeys passed 3/3 on each OS. Windows build ID was `yBDjx7a2yLzXrW65IoRbW` and Ubuntu build ID was `QKNEaKudd1zHmP5wtrOp-`.

Six view changes created 48 canvas elements and made 125 width and 125 height assignments in each build. Full-journey retained JavaScript heap after explicit garbage collection ranged from 9.01–9.05 MiB before and 9.17–9.19 MiB after. A short session samples retained JavaScript memory only. GPU allocations, long-session memory growth, physical-device thermal limits and OS keyboard performance require separate measurement.

The local raw samples and selected-crown geometry are under `.cache/mobile-navigation/` in `performance-{before,after}-{1x,4x,repeat-4x}.json` and `camera-{before,after}.json`.
