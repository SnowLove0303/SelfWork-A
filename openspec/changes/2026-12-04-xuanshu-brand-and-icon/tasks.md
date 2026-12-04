# Tasks: XuanShu Brand & Commercial Celestial Pivot Icon Upgrade

- [x] 0.1 Tag rollback baseline (`baseline/pre-xuanshu-rebrand` at `4c7ece2`) and create OpenSpec change
- [x] 1.1 `[REQ-BR-02]` Crop and superellipse-mask Celestial Pivot into crisp transparent `1024x1024` master RGBA PNG, update `src/assets/app-icon.png`, and generate full Tauri icon suite via `pnpm tauri icon`
- [x] 1.2 `[REQ-BR-01][REQ-BR-03]` Update visible brand identity to `玄枢` in `index.html`, `src/components/Titlebar.tsx`, `src/components/Sidebar.tsx`, and `src-tauri/tauri.conf.json` (preserving `com.selfwork.workbench` identifier)
- [x] 2.1 `[REQ-BR-04]` Verify `pnpm check`, `pnpm build`, `cargo check`, `check-ui-slop.mjs`, `openspec validate --strict`, inspect generated icons & live titlebar, commit cleanly, build `pnpm tauri build --no-bundle`, and deploy `玄枢.exe`
