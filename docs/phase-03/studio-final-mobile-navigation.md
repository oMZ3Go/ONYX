# Mobile workspace navigation

## Recovery and baseline · December 3, 2026

Development resumed on `feat/design-studio-editor` at `804197802a42a898c740a191e1a49b683dd2118d`. The fetched feature branch matched HEAD and the GitHub account had push access. The incoming index was empty. The workspace contained 88 modified tracked paths and 13 untracked entries. A local development-origin setting accounts for the additional tracked change since the December 2 report. It belongs to the local checkout and is excluded from publication.

The preserved December 2 production build supplies the visual baseline. Matched captures cover eleven small-screen profiles and four desktop profiles. Desktop captures include the workspace, a selection and Arrange Workspace. Raw captures are in the ignored `.cache/mobile-navigation/before/` directory. Historical verification counts apply to the preceding build. See the [December 2 report](studio-final-mobile.md).

## Implementation record

- **Group A** recovered the feature branch, existing artwork, prior implementation, toolchain and production baseline. The supplied wireframe sets the order of the mobile top bar, two parent navigation buttons, hoodie, seven-action toolbar, selected title and scrolling content. The workflow footer occupies the bottom when the panel closes.
- **Groups B–D** delivered the mobile structure, panel interactions and canvas commands. Native touch gestures must finish before a deliberate canvas tap can dismiss an unpinned panel. Pin and panel fullscreen are workspace preferences. Tab navigation, including the fullscreen title menu, belongs outside document history.
- **Group E** established shared menus and scrollbar styling. The dropdowns share one focus and dismissal model. The scrollbar uses the browser's scrolling mechanism and tracks activity independently of keyboard focus or pointer hover.

The menu-button keyboard pattern informs arrow-key navigation, Escape and focus restoration. A compact anchored menu keeps recurring commands near their trigger. Fullscreen sheets give browsing and text editing room on a phone. The iPad creative workspace provides a precedent for placing selection commands close to the work. [W3C menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) · [Apple menus](https://developer.apple.com/design/human-interface-guidelines/menus) · [Apple sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Illustrator workspace](https://helpx.adobe.com/illustrator/ipad/get-started/overview-and-setup/workspace-on-iPad.html)

## Integrated visual review and production checks

The upper menus now select all seven destinations. A shared menu component handles focus, keyboard traversal, light dismissal and reduced motion. The viewport breakpoint remains 1000 CSS pixels. Fullscreen is an application-level panel with a title menu. Pin and fullscreen use dedicated workspace keys. The seven canvas commands, five selection commands and object-specific options use the existing editor and history. New regression journeys exercise real touch release, cancellation and pinch takeover.

Real screenshots exposed fullscreen header stacking and an unused selection column shifting the landscape garment. Those were corrected during the visual pass. An initial production snapshot verified placement, IME draft entry, the Arabic upload workflow and direct panel access. The intermediate runs also exposed tests reading the removed footer and a timed observation of a fast reverse animation. Focused production verification continues against the integrated corrections.

The native Windows Chromium thin scrollbar probe painted end arrows in rows 10?15 and 140?145 of its 140px test track at a non-extreme offset. The replacement uses the measured classic thin gutter, a transparent track and explicit zero-size scrollbar buttons. Overlay platforms retain their native thin track. A passive capture listener observes each actual scroll owner. The first event starts one owner timer, subsequent events update a timestamp, and inactivity fades the thumb. Touch, wheel, focus and key events retain native behavior. Forced colors uses the platform controls.

The existing 37-file integrity comparison passed all 37 checks against Git. The final Windows production review is served on local port 3137. Raw diagnostics are under the ignored `.cache/mobile-navigation/` directory.

## Release checkpoint

Group F covered all 24 requested visual states. The matched review covered eleven compact and four desktop profiles. The largest desktop pixel difference occupied less than 0.048% of the frame. Each of the twelve desktop pairs had identical measured component bounds. At the wireframe's 518 × 878 size, the open Text panel leaves room for a 494 × 247 CSS-pixel hoodie, up from 337 × 168.5. The recording shows actual menu and panel motion. [Visual comparisons and recording](../spikes/evidence/studio-mobile-navigation/README.md) · [Measured interaction costs](studio-mobile-navigation-performance.md)

Group G entered complete regression on Windows and Ubuntu using Node 24.22.3, npm 11.19.1, the locked dependencies, production Chromium and two workers per platform. Both quality checks passed formatting, ESLint, type checking, 240 unit tests and the production build. A comparison of 391 normalized application, asset, test and configuration inputs matched between platforms, using the published Next configuration for the comparison. The machine-specific Windows setting concerns development origins.

The first Ubuntu full run passed 420 of 427 cases. Two legacy-dock tests still expected Pin to be absent, two shared a helper which chose an inert fullscreen title during its exit, two sampled the aligned footer controls on different animation frames, and the Arabic keyboard journey targeted the former Hand button. The five seeded legacy dock positions and both languages still verify document and desktop-preference integrity. The corrected fullscreen helper passed six consecutive Ubuntu runs. Both footer and both migration journeys passed the focused production recheck. The later motion and rendering checks below cover the subsequent release build.

The 104 public files matched the base commit, including all garment, artwork and studio-font originals. Dependency manifests and the lockfile are unchanged. Both full and production-only npm audits returned zero findings. GitHub's advisory API still records the Picomatch advisory as withdrawn. [Security review](security-review.md) · [GitHub advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)

### Final motion and rendering checks

The first Windows run passed 419/427. Its traces also caught a preview image handle detaching as the decoded original took its place. The strict zoom comparison now measures both live rectangles on the same browser turn. A delayed route replay on the baseline and candidate established that the section CTA completed navigation after the generic assertion window. Its test awaits the real App Router commit. Responsive-image verification now scrolls natively and waits for every original test image to decode.

The second Ubuntu run passed 427/428. The landing motion switch exposed a native scrollbar fade on an ancestor after Pause Motion. Scrollbars now honor the landing preference as well as system reduced motion and forced colors, including an animation already in flight. A new regression freezes a real fade, activates Pause Motion and checks both that cancellation and the next native scroll. The Arabic category-dot trace on Windows showed all four separated followers before their short return animation finished. The test now observes that intermediate frame while the pointer actually moves, retaining its exit and cleanup assertions.

The release candidate passed 429/429 Chromium cases on Ubuntu in 15m39s with zero skipped, flaky or failed cases. The ten repeated landing-motion checks and all eight final Firefox and WebKit navigation, fullscreen and scrolling checks passed. Firefox and platform overlay scrollbars use the styling their native engine provides. WebKit reports that it ignores the Chromium viewport keyboard hint. The focused tests record this exact diagnostic. Physical phones and operating-system keyboards require separate device verification.

Portable coverage includes 54 application source files, both translation catalogs, 44 browser support and spec files, two project skills and the linked design guidance, reports and curated visual evidence. The release adds no dependencies. The Studio still uses the existing canonical transforms, original sources, clipping and V4 preview mapping. The garment registration is uncalibrated.

## Final local release

The application and browser-test commit is `dd4eedeb740ecb4cad539bd22c74d6600001f34a`. Windows ran 429/429 production Chromium tests in 36m36s. Ubuntu 26.04.1 ran 429/429 in 15m39s. Both complete runs used two workers and reported zero failures, retries, flakes or skips. The second Windows investigation run had passed 427/428 before the timing correction to the pointer test. The exact-candidate quality checks also passed all 240 unit tests on each platform. All 391 normalized runtime, asset, configuration and verification inputs shared the digest `c69bc0c1382fdc3dbfb24de832da2f9000f05c8f8a3867ea80e2e68d269e8eef` across the two release environments.

The Git audit included the 100 application and test files and 17 project documentation, skill and evidence paths. The only excluded working-tree change is the machine-specific development-origin setting. The owner authorized publication to `feat/design-studio-editor`. The application commit and its following evidence commit constitute the release. The branch's Quality history identifies the check for each published tip. [Feature branch](https://github.com/oMZ3Go/ONYX/tree/feat/design-studio-editor) / [Quality history for this branch](https://github.com/oMZ3Go/ONYX/actions/workflows/quality.yml?query=branch%3Afeat%2Fdesign-studio-editor)
