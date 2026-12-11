# Proposal: Global UI Design System Foundation, Semantic Primitives & Dual-Theme Workbench (`2026-12-11-ui-design-system-and-dual-theme`)

## Summary
Upgrade SelfWork (玄枢) from isolated dark-only custom styling (`21` ad-hoc `fixed inset-0` overlays, `7` native `<select>` elements, `54` non-mindmap files with arbitrary Tailwind `px`/`#hex` drift, and `29` files with non-semantic `<div/span onClick>` handlers) to a cohesive, accessible, dual-theme (Dark default + Light + System) UI architecture built on Radix UI primitives (`@radix-ui/react-dialog`, `@radix-ui/react-select`, `@radix-ui/react-popover`), semantic Tailwind/CSS Design Tokens, and a 5-layer Computer-ready verification pipeline.

## Why
1. **Visual Fragmentation on Windows Dark/Light**: Native `<select>` elements render glaring white OS dropdown menus inside SelfWork's dark slate shell, while switching a MindMap canvas to a light paper theme creates harsh dark-frame/bright-paper contrast.
2. **Ad-hoc Overlay Maintenance & Accessibility Gaps**: `21` hand-rolled `fixed inset-0` modals lack unified focus trapping, portal stacking, and ARIA guarantees, while `29` components use non-semantic clickable `<div>`/`<span>` wrappers invisible to keyboard users and automated Computer Use trees.
3. **Token Drift Blocking Global Theming**: Over `220` hardcoded hex utilities in non-mindmap components bypass semantic tokens, preventing single-source theme switching.

## User-Confirmed Scope Decisions (`1A 2A 3A`)
- **1A (Radix Primitives)**: Introduce headless accessible Radix UI primitives (`dialog`, `select`, `popover`) wrapped in `src/components/ui/` matching `.vk-*` tactile aesthetics.
- **2A (Dual Theme Defaulting Dark)**: Preserve `'dark'` as the default `themeMode`, adding `'dark' | 'light' | 'system'` selection in `设置 → 外观背景` with immediate live switching and SQLite/localStorage persistence.
- **3A (Global Workbench Coverage)**: Clean all global shell chrome, Settings, Launcher, Tasks, Docs, shared UI, and MindMap outer shell modals/selects (preserving internal MindMap canvas node color catalogs/palettes).

## RTM & Issue Traceability
- **REQ-A1 / [ISSUE-01]**: Parameterize `.vk-*` and Tailwind utility tokens across dark & light surfaces, eliminating non-mindmap arbitrary `px`/`#hex` token drift.
- **REQ-A2 / [ISSUE-02], [ISSUE-03]**: Introduce `Dialog`, `Select`, `Popover`, `Button` primitives in `src/components/ui/`; replace all `7` native `<select>` elements, unify modal dialogs on Radix Dialog, and convert non-semantic interactive `<div>`/`<span>` elements to semantic `<button>` or ARIA-compliant controls.
- **REQ-A3 / [ISSUE-04]**: Add Light & System workbench themes (`[data-theme="light"]`, adapted `AmbientBackdrop`, L2 `appearanceEngine` `themeMode` normalization & resolution, and theme selector UI).
