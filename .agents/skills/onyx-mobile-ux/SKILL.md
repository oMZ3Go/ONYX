---
name: onyx-mobile-ux
description: Evaluate or design touch-first ONYX Studio workflows, responsive sheets, editing controls, gesture ownership, and phone or tablet layouts. Use when changing how touch users navigate or edit the garment.
---

# ONYX mobile UX

- Start with the [mobile workspace decisions](../../../docs/design/studio-mobile-workspace.md) and open the current flow in a touch browser context. Inspect the canvas, destination dock, view controls, edit palette, and retained panel together. Use 320 × 568, a typical phone such as 390 × 844, and a short landscape case for changes that affect placement or reach.
- Keep the working garment visible and the frequent destination or contextual action within thumb reach. Check 44 CSS-pixel targets and their hit areas. Keep the next action clear during scrolling, panel expansion, preview, and dismissal. Reserve space for safe areas and the visual viewport with a keyboard open. Keep input, commit, and return-to-selection paths reachable with Arabic and English text.
- Check native scroll inside the panel and explicit ownership on the stage. A selection drag or transform owns its active pointer. A second touch cancels tentative object edits before camera pinch takes over. Check release, cancellation, native keyboard dismissal, and the canvas after switching views. Navigation and panel operations preserve document history.
- For substantial redesigns, compare the current flow and meaningful alternatives with the same object and task. Record taps to place or edit and return, fitted garment area, reachable controls, and overlap or scroll failures. Exercise complete journeys such as browse → preview → place → transform → undo, or open Layers → reorder → close → resume editing.
- Interact with the actual page and inspect screenshots at key states before completion. Use emulated touch for repeatable viewport, gesture, and locale checks. Report physical iPhone Safari and Android Chrome findings separately when devices were used, and identify any outstanding keyboard, browser chrome, rotation, or sustained-performance checks.
