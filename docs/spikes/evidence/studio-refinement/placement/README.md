# Picking garment parts and recovering clipped artwork

These captures use the original catalog Crown in isolated Playwright Chromium profiles on Windows at DPR 1. The local Phase 03.3 production preview used the new cotton material. No customer assets or browser state were involved.

| Step                             | English, 1440 × 900, dark                                                            | Arabic, 390 × 844, light                              |
| -------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Choose the region                | [Desktop panel](en-placement.webp) · [Hood](en-hood.webp) · [Pocket](en-pocket.webp) | [Hood](ar-hood.webp) · [Pocket](ar-pocket.webp)       |
| Confirm placement                | [Draft](en-draft.webp) · [Inserted](en-inserted.webp)                                | [Draft](ar-draft.webp) · [Inserted](ar-inserted.webp) |
| Drag past the last visible pixel | [Clipped](en-clipped.webp)                                                           | [Clipped](ar-clipped.webp)                            |
| Drag the selected grip back      | [Recovered](en-recovered.webp)                                                       | [Recovered](ar-recovered.webp)                        |
| Watch the complete interaction   | [Mouse recording](en-pocket-recovery.webm)                                           | [Emulated touch recording](ar-pocket-recovery.webm)   |

On the [earlier production build](en-clipped-before.webp), Crown at (859, 197.15) still showed a selection frame after leaving the pocket. The reverse drag could not move it. Both recordings show the independent move control on the current build. Starting at (859, 685) and moving the frame upward by half the hoodie height completely hid the artwork. The return drags finished at (859.008, 685.047) with the mouse and (859.022, 685.059) with touch. Both retained the 245.66 × 248.36 frame and original orientation. The history contained exactly one insertion and two drags, plus the blue color choice in the English run.

The recordings use normal motion. The automated checks in `design-studio-target-recovery.spec.ts` separately exercise a Chromium pen return drag, touch cancellation, recovery through Layers, Undo and Redo, a rotated item in Both view with zoom and Clip to Hoodie disabled, and the 667 × 375 single-dialog picker. Physical devices and calibrated print placement remain unverified.
