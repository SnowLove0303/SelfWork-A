# Design: Dual-Layer L2 Toolbar Geometry Regression Gate

## 1. Three-Way Architecture Separation & Class A–D Classification
| Layer | Role | Artifact | Boundary Rule |
| --- | --- | --- | --- |
| **L1 (Pluggable Contract Schema)** | Declarative viewports, gutter minimums, forbidden regex patterns, module navigation probes | `scripts/toolbar-layout-contract.json` | Adding a 5th module, new viewport, or updated gutter minimum edits ONLY this JSON (`git diff == 0` on L2 gate scripts) |
| **L2 (Generic Gate Engines)** | Pure static header contract scanner & zero-dependency CDP geometry evaluator | `scripts/check-responsive-toolbar-contract.mjs`, `scripts/verify-toolbar-geometry.mjs` | **Class D** — zero module-specific names hardcoded in engine logic; pure contract-driven evaluation + built-in falsifiable adversarial probes |
| **L4 / Harness Wiring** | Standard CLI commands & project constitution registration | `package.json` (`check`, `check:layout`, `verify:geometry`), `AGENTS.md` | Automatically invoked on `pnpm check` and release verification; `0` bytes added to global `GEMINI.md` |

## 2. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: Both the static contract evaluator and the CDP geometry evaluator operate purely on CSS class roles (`.vk-header-bar`, `.vk-stage-gutter-x`, `.vk-split-gutter-x`) and L1 JSON contract entries. Deleting any existing module or replacing it with an unrelated React/Vite app still works by editing only `scripts/toolbar-layout-contract.json`.
2. **Non-Externalizability**: TypeScript (`tsc`) cannot detect CSS Flexbox right-padding invasion or viewport-vs-container breakpoint mismatch; only executable static + rendered DOM geometry gates can enforce these invariants mechanically.
3. **Universal Invariants**:
   - Every stage/split header preserves `scrollWidth <= clientWidth + 1` (zero horizontal overflow).
   - Every stage/split header preserves `headerRect.right - maxVisibleChildRight >= minRightGapPx` (non-invaded right breathing space).
   - Non-empty header headings retain readable rendered width (`>= minHeadingWidthPx`).
   - Browser/server lifecycle cleanup runs unconditionally in `finally` blocks so aborted or failed runs never orphan background processes.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Scenario 1: Static contract scan + `--self-test` synthetic violation matrix (3 orthogonal static regressions).
   - Scenario 2: Live headless CDP sweep across 5 viewports (`960x680`..`1600x900`) × 4 modules + telemetry drawer tight-mode toggle + `--adversarial-test` live DOM overflow/gutter-collapse injection.

## 3. Axiom 93 Harness Enforcement Four-Question Proof
1. **Reachability (`reachabilityPath`)**: `package.json` wires `check:layout` directly into `pnpm check` (run on every coding step), and `AGENTS.md` Layer 2 mandates `pnpm run verify:geometry` before UI release.
2. **Anti-Bypass Strength (`antiBypassLayer`)**: Hard L2 CLI scripts returning non-zero exit codes on contract or geometry violation; zero reliance on natural-language memory.
3. **Cross-Harness Equivalence (`crossHarnessMapping`)**: Pure Node 24 ESM + `package.json` scripts + `AGENTS.md`, working identically under Antigravity, Codex, Claude Code, CI, and developer shells with zero extra `npm` packages.
4. **Falsifiable Verification (`falsifiableTest`)**:
   - Static falsification: `node scripts/check-responsive-toolbar-contract.mjs --self-test` verifies 3 injected bad code fixtures fail.
   - Dynamic falsification: `node scripts/verify-toolbar-geometry.mjs --adversarial-test` injects live DOM `paddingRight: '2px'` and `400px` overflow spacer via CDP and proves both are caught.

## 4. Concrete Input / Determination / Output Examples (Axiom 92)
- **Positive Example (Baseline Compliant Build)**:
  - Input: `pnpm run verify:geometry` against current `dist/`.
  - Determination: Ephemeral HTTP server serves `dist/`; headless Edge/Chrome checks all 5 viewports × 4 modules + `960x680` telemetry-open tight mode.
  - Output: Tabular pass report (`rightGapPx = 24px` on stage headers, `20px` on split headers, `overflow = false` across all probes), exit code `0`.
- **Orthogonal Cross-Module Example (Adding a Future 5th Module)**:
  - Input: Developer adds a new module entry to `scripts/toolbar-layout-contract.json` with `minRightGapPx: 24`.
  - Determination: Gate engine dynamically reads the new entry with zero engine code edits.
  - Output: New module automatically audited across all 5 viewports.
- **Adversarial Counter-Example (Developer Adds Two Wide Buttons Causing `8px` Right-Edge Squeeze)**:
  - Input: Header right button shifts to `rightGapPx = 8px` (`< 24px`) at `1120x720`.
  - Determination: Geometry assertion evaluates `8 < 24` -> FAIL.
  - Output: Prints `[FAIL] viewport=1120x720 module=... rightGapPx=8 < min=24`, exits with code `1`.
