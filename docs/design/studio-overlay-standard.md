# Studio overlays

Use the native modal dialog for inspecting a full artwork source or making a set of workspace changes. Both tasks temporarily take keyboard and pointer input. Use a non-modal anchored popover for a short, local choice. Use a docked sheet for tools people need while they continue working on the garment. The compact workspace panel supports that last workflow.

## Anatomy and presentation

- A header pairs the localized title with a trailing 44 × 44 close button. Supporting copy explains the task only where needed. The title and close button exchange sides in Arabic.
- The body owns its task. Image Preview uses a neutral mid-tone checker, contains the original aspect ratio, and reserves header and footer space. Dark and light transparent strokes remain visible. Its metadata uses isolated dimensions and localized file size where available. A vector preview retains its intrinsic coordinate system.
- Arrange Workspace shows its actual physical left and right docks in both locales. Each panel row exposes visibility, dock transfer, and stack order. Reset restores the existing layout defaults. Done dismisses the dialog.
- The footer groups the primary action and secondary metadata or actions. Use the existing selected surface and ink for the primary action, with a bordered secondary control. Reserve destructive styling for an action that deletes user content.
- Use the inherited Studio background, text, muted, control, border, hover and selection tokens. The shared surface has a 16px desktop radius, a 12px phone radius, a single border and a restrained shadow. Content padding scales from 12–20px. Separate header and footer with one-pixel rules.
- Center the modal inside the current visual viewport. On phones leave an 8px outer gutter. Bound the height, contain scrolling and reduce preview height on a landscape phone. Keep safe-area space available. A sheet can reuse the same header, border, buttons and typography without claiming modality.
- Empty states belong in the body and explain what is missing. Keep Close and other valid actions available. Provide an inline error when a placement fails.

## Interaction

Headers pair a 36px icon tile with the window title and a physical 44px close target. A thin, low-contrast diagonal rule repeats inside the header. The body with the image, vector paths or checkerboard has its own clean surface. A desktop modal uses a static 3px backdrop blur when the browser supports filtering. Phones and reduced-motion sessions use a plain scrim. Only opacity and the surface transform animate. Forced-colors mode uses native contrast without the pattern.

Open the dialog immediately with `showModal()`. The shared `useStudioDialog` hook moves the surface 6px and scales it from 0.986 while fading in over 180ms. Closing reverses the current motion at 1.25×, taking at most 144ms. The matching scrim fades independently. The modal stays mounted and inert until dismissal finishes. Reduced-motion users receive the completed state immediately.

Give the dialog an accessible title. The header close button receives initial focus. Escape, the close button and an actual backdrop click dismiss it. A drag cancellation takes precedence in Arrange Workspace. Restore focus to the initiating control when it still exists. Native background inertness isolates Tab and pointer input. Keyboard focus remains visible, pressed and hover states remain distinct, and opening or dismissing a surface during inspection leaves the design history intact.
