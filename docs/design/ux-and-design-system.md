# UX direction, editor structure and provisional design system

The Design Studio now uses the official identity described under [Tokens and assets](#tokens-and-assets). Its shared dialog design and motion are documented in the [Studio overlay standard](studio-overlay-standard.md). The experience and information architecture below record the original planning direction.

Phase 01 update (2026-10-19): the owner supplied official PNG logos, four brand colors and all landing artwork. Arabic is the default RTL locale; English is LTR. The shared landing page, semantic tokens and responsive motion are now implemented. [Implementation conventions](../phase-01/implementation.md) supersede the provisional storefront/token/locale statements below; editor proposals remain future work.

Status: direction **R**; brand preservation and mobile-first behavior **C**. Official identity/locale choices remain U-01/U-05. Phase 00 is a foundation screen, not the commercial homepage.

## Experience and information architecture

Make clothing/design the focus of the future storefront. Use deliberate typography, breathable spacing and optimized garment photography once approved. Discovery emphasizes three understandable paths: buy a design, customize a template, start from blank. Prices/availability and a sizing guide belong near garment decisions. Avoid an admin-like grid of unrelated controls in the shopping experience.

The studio groups tasks into **Garment**, **Artwork**, **Layers**, **Review**. Garment controls select full variants; artwork tools add images/text/shapes; layers expose selection/ordering/locking; review shows both sides, warnings, garment options and price. File actions handle two local projects, portable import/export and preview download. Keep print boundaries visible while editing and explain what lies outside them. Review must distinguish a garment preview from production art.

Desktop recommendation: compact top bar for file/undo/side switch, canvas center, tools on one side, contextual properties/layers on the other. Only show properties relevant to selection. Provide numeric position/size/rotation inputs as alternatives to dragging. Do not represent advanced tools as unexplained icon-only controls.

Mobile recommendation: large canvas viewport, front/back switch, bottom tool rail, one contextual sheet at a time and persistent review action above safe-area insets. Text entry uses a real accessible input/textarea if required by the engine; keep it reachable when the software keyboard opens. Define one-finger object drag versus canvas pan, pinch zoom and selection gestures; offer visible buttons for every critical gesture. Avoid disabling page/browser zoom globally.

In-app browser handling: save before leaving for WhatsApp, offer a second explicit open action after upload completes, retain copy-message fallback, and explain when downloads require opening in the system browser. Do not assume file pickers, downloads or background tabs behave identically to full browsers. Phase 02 tests the actual devices/apps.

## Tokens and assets

The official palette is charcoal `#243136`, navy `#1A3651`, muted blue `#8AA9BA`, and light grey `#DDDDDD`. [Shared tokens](../../src/styles/tokens.css) hold these four primitives and supporting neutrals. Studio chrome derives theme-aware surfaces, separators, interaction colors and focus rings from the primitives. Use muted blue to signal selection or action. User artwork and text have their own creative palette.

The creation palette pairs six swatches with a labeled native color picker and an editable HEX field. Text, parametric shapes and recolorable sticker regions share up to six distinct recent colors on this browser. Put the most recently accepted color first. Keep intermediate picker values in the draft and keep the palette preference outside the document's history. Use the existing vector catalog for sticker cards and preserve the original artwork names, dimensions and source images in previews.

The original clothing-hanger artwork lives in [`public/brand`](../../public/brand/). Use `onyx-logo-light.png` on dark surfaces and `onyx-logo-navy.png` on light surfaces. The alternate `onyx-logo-blue.png` is available for surfaces with sufficient contrast. Preserve the mark’s aspect ratio and lettering. The supplied [brand reference](../brand/onyx-brand-reference.jpeg) remains a source asset.

Use the existing DM Sans Latin interface face and Arabic type system. Fonts for editable artwork have separate licensing and rendering requirements. On phones, the two upper menus choose the open panel. Seven commands sit below the hoodie, and selection actions appear on its physical right in both languages. [Studio overlay standard](studio-overlay-standard.md) · [Mobile workspace](studio-mobile-workspace.md)

## Accessibility and responsive acceptance

Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Semantic headings/landmarks, visible focus, useful labels and logical tab order are baseline. Text contrast aims at 4.5:1 (large text 3:1); controls/focus need discernible contrast. Target 44 px touch areas where practical. A DOM object list and labeled property forms expose canvas state; announce selection/save/validation changes without flooding live regions.

Respect reduced motion and avoid attention-demanding loops. Future CTA motion must not delay navigation or obscure focus. Dialogs/sheets handle focus entry, escape, focus return and background interaction correctly. Errors include explanations and recovery actions, not color alone. Do not use muted availability styling that makes its label unreadable.

Validate 320/390/768/1280 CSS-pixel layouts, 200% zoom, landscape rotation and long Arabic labels. Use logical CSS properties for RTL; keep brand/product names and numeric values properly isolated when mixed with Arabic. Final UI language is unresolved, but Arabic/English artwork must work regardless of interface direction. Phase 01 produces approved wireframes and an asset inventory before a real storefront is implemented.

## Studio surfaces and actions

The Studio panel frame uses one fine theme-aware edge, a shallow inset highlight and a 14px radius. Nested catalog cards use a quieter edge and a 9px radius. Reserve the landing page’s 115° muted-blue gradient for primary placement and completion actions. Secondary actions use a low-contrast navy or paper surface. Icon toggles communicate selection with fill and a short lower indicator. A separate focus ring identifies keyboard position. Keep the 44px touch rectangle stable during press.

Native scrollbars use a thin theme-aware thumb on a transparent track. The browser owns momentum, keyboard scrolling and thumb dragging. An eligible scroller observes its first scroll and the browser’s scroll-end event. This uses no animation loop, React render or custom scrolling engine. Hover and keyboard focus keep the thumb discoverable, and forced color mode restores system styling. System overlay policies and arrow shapes vary by platform.
