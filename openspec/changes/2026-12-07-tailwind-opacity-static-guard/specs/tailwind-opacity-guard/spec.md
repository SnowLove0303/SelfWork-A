## ADDED Requirements

### Requirement: L2 Static Guard for Tailwind v3 Color Opacity Modifiers
The repository SHALL enforce a zero-token L2 static guard (`scripts/check-tailwind-opacity.mjs`) inside `pnpm check` that dynamically reads the active Tailwind opacity scale (`tailwindcss/defaultTheme` + `tailwind.config.js`) and fails with a non-zero exit code if any source file contains a Tailwind color utility with an unbracketed numeric opacity modifier outside that scale.

#### Scenario: Guard blocks invalid bare opacity modifiers and accepts arbitrary bracketed opacities
- **WHEN** `node scripts/check-tailwind-opacity.mjs --self-test` runs against synthetic samples containing `bg-[#3b95eb]/14`, `border-white/12`, `to-[#6f5ad6]/05`, `bg-[#3b95eb]/[0.14]`, `bg-white/15`, and non-utility strings like `https://example.com/14`
- **THEN** all invalid bare opacity modifiers are reported with exact file/line/token and suggested `/[0.xx]` replacement
- **AND** valid default steps (`/15`), arbitrary bracketed values (`/[0.14]`), and non-utility URLs/fractions report zero false positives.

### Requirement: Zero Silent-Drop Opacity Modifiers in Compiled Frontend CSS
All existing frontend components and L1 style catalogs in `src/` SHALL pass `scripts/check-tailwind-opacity.mjs` with zero violations so every declared color opacity compiles into the production Tailwind CSS bundle.

#### Scenario: Production CSS compiles formerly dropped opacity classes cleanly
- **WHEN** all 63 invalid bare opacity occurrences across `src/` are converted to explicit `/[0.xx]` arbitrary modifiers and `pnpm check && pnpm build` completes
- **THEN** `node scripts/check-tailwind-opacity.mjs` exits `0` with `0 violations`
- **AND** the compiled `dist/assets/index-*.css` bundle contains generated CSS rules for `/[0.14]`, `/[0.34]`, and `/[0.05]`.
