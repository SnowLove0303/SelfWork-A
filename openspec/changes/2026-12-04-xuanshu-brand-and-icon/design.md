# Design: XuanShu Brand & Celestial Pivot Icon Upgrade

## 1. Data-Safety Invariant
- `src-tauri/tauri.conf.json` keeps `"identifier": "com.selfwork.workbench"` unchanged so Tauri AppData SQLite databases and WebView2 localStorage paths do not migrate or reset.
- Only visible product/window titles (`"productName": "玄枢"`, `"title": "玄枢"`) and visual icon assets change.

## 2. Commercial Icon Processing Pipeline
1. Measure exact squircle bounds on `celestial_pivot_icon_final_1796365092453.jpg`, crop squarely to the anodized metallic tile, apply an anti-aliased superellipse (`|x|^n + |y|^n <= 1`, `n = 4.6`, supersampled) transparent RGBA mask, and export master `1024x1024` RGBA PNG (`src-tauri/icons/icon-master-1024.png` -> `src/assets/app-icon.png` at `512x512`).
2. Run `pnpm tauri icon` on the `1024x1024` master PNG to generate all official Tauri v2 icon assets (`32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, multi-frame `icon.ico`, `icon.icns`, and Windows Store logos).
3. Remove redundant outer border box around `BrandLogo` in `Sidebar.tsx` so the transparent squircle icon's own machined titanium rim shines cleanly at `18px` in the titlebar.

## 3. Double List
- **Will Modify**: `index.html`, `src/components/Titlebar.tsx`, `src/components/Sidebar.tsx`, `src-tauri/tauri.conf.json`, `src/assets/app-icon.png`, `src-tauri/icons/*`.
- **Will Deploy**: `F:\App Location\SelfWork\玄枢.exe` (keeping `SelfWork-pre-xmind-backup.exe` and rollback tags `baseline/pre-xuanshu-rebrand` untouched).
- **Keep Unchanged**: `identifier`, SQLite schema/keys, Rust backend logic, UI layout/tokens.
