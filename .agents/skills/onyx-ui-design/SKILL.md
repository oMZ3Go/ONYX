---
name: onyx-ui-design
description: Design or review ONYX Studio UI, visual hierarchy, typography, icons, responsive panels, and overlays across Arabic and English and both themes. Use for interface changes and visual design audits.
---

# ONYX UI design

1. Open the relevant Studio state and inspect the rendered UI, including its selected, disabled, and overlay states when relevant. Read the [design system](../../../docs/design/ux-and-design-system.md), [tokens](../../../src/styles/tokens.css), and the affected workspace styles. Use the existing icon component and locale message structure when extending a control.
2. Keep the garment and current task visually dominant. Group related actions by purpose and use spacing, alignment, typography, and existing surface colors to show priority. Compare meaningful alternatives for substantial changes using the same view, content, and editing task. Prefer ONYX's existing visual language over ornamental badges, repeated headings, and generic decoration.
3. Check Arabic text at its natural width and weight. Use logical alignment for localizable content. Keep physical garment controls and registered geometry in the same place across locales. Check icon stroke, optical centering, label fit, focus visibility, target size, and contrast in both themes.
4. Follow the [overlay standard](../../../docs/design/studio-overlay-standard.md) for focus, dismissal, and surface choice. Reduce panel density without hiding the next task action. Keep motion short and use reduced-motion behavior. For substantial touch workflow changes, load `onyx-mobile-ux`.
5. Before completing material UI work, capture and inspect before and after browser screenshots of the affected desktop and mobile states. Verify keyboard and pointer behavior where changed and report the concrete visual differences and any unverified states. Use `onyx-visual-testing` for the browser workflow.
