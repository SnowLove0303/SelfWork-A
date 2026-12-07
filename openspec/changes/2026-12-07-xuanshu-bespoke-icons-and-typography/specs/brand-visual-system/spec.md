## ADDED Requirements

### Requirement: Bespoke Celestial-Pivot Duotone Iconography System
The workbench SHALL provide a dedicated, single-source-of-truth custom SVG icon library (`src/components/ui/XuanshuIcons.tsx`) aligned with the **玄枢** geometric aesthetic for all primary workspace modules (`launcher`, `tasks`, `mindmap`, `docs`), module sub-navigation headers, and launcher item types (`bundle`, `app`, `script`, `url`, `folder`).

#### Scenario: Resting vs active workspace navigation eliminates noisy colored square boxes
- **WHEN** a user views the left workspace navigation rail in expanded or collapsed mode
- **THEN** inactive module icons render directly as refined sculpted cool-slate glyphs without colored border boxes, while the active module illuminates with a bespoke two-tone luminous SVG gradient matching its semantic palette inside the `.vk-seg-active` capsule.

#### Scenario: Module sub-navigation headers and launcher item types share cohesive bespoke silhouettes
- **WHEN** a user switches across Launcher, Tasks/Memos, MindMap partitions, and Docs
- **THEN** sub-navigation headers display refined subtle-variant bespoke glyphs (avoiding cartoonish generic rocket/checkbox duplication), and Launcher item tiles/combo cards use unified bespoke duotone glyphs with calm glass-rim medallions.

### Requirement: Commercial-Grade Offline Multi-Weight Global Typography
The workbench SHALL bundle self-hosted offline variable fonts (`@fontsource-variable/inter` for Latin/numerals, `@luzixu/harmonyos-sans` for Simplified Chinese/CJK, and `@fontsource-variable/jetbrains-mono` for monospace paths/code/telemetry) and apply them globally via single-source-of-truth CSS tokens (`--font-sans`, `--font-mono`) with `font-synthesis: none` and calibrated dark-mode tracking and optical features.

#### Scenario: Offline Windows desktop rendering replaces Microsoft YaHei with true variable weights
- **WHEN** the desktop app launches completely offline on Windows
- **THEN** all Chinese UI text renders in bundled `HarmonyOS Sans` with true `400 / 500 / 600 / 700` weights (zero synthetic faux-bold smearing), all Latin text and numeric counters render in `Inter Variable` with OpenType `cv02/cv03/cv04/cv11` features and `tabular-nums`, and code/paths/telemetry render in `JetBrains Mono Variable`.

#### Scenario: Typography tokens propagate consistently across all four workbench modules
- **WHEN** a user navigates between Launcher, Tasks/Memos, MindMap canvas/partitions, and Docs/Tables
- **THEN** `body`, `.doc-typography`, Tailwind `font-sans`/`font-mono`, and MindMap `styleEngine` sans/mono presets all resolve through the unified L1 typography tokens without falling back to `Microsoft YaHei`.

### Requirement: Harmonized Tinted Obsidian-Glass Primary Action Control
The global primary button token (`.vk-btn-primary`) SHALL replace high-chroma bright-blue plastic fills and colored drop-shadow glows with a restrained tinted obsidian-glass sapphire material harmonized with the dark cool-slate workbench, preserving full 5-state feedback (`default`, `hover`, `active`, `focus-visible`, `disabled`) and WCAG AA+ contrast across all modules and modals.

#### Scenario: Primary CTA harmonizes with ghost toolbar controls across all modules
- **WHEN** a user views primary actions such as `+ 新建项`, `新建便签`, `新建导图`, table actions, or modal confirmation buttons
- **THEN** all primary buttons render via the unified `.vk-btn-primary` tinted obsidian-glass surface with crisp ice-blue specular top rim, zero colored outer glow, clear primary hierarchy above ghost controls, and high-contrast `#d8eeff` / `#f4faff` foreground text.
