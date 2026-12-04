## ADDED Requirements

### Requirement: XuanShu Brand Identity and Commercial Squircle Icon Pipeline
The workbench SHALL adopt **玄枢** as its visible brand identity across `index.html`, the custom titlebar (`src/components/Titlebar.tsx`), logo metadata (`src/components/Sidebar.tsx`), and Tauri window/product configuration (`src-tauri/tauri.conf.json`), paired with the transparent-masked "Celestial Pivot (天枢星仪)" commercial squircle icon across `src/assets/app-icon.png` and all multi-resolution Tauri icon assets (`src-tauri/icons/*`), while keeping `identifier` (`com.selfwork.workbench`) and all storage keys strictly unchanged so existing local data remains intact.

#### Scenario: Titlebar, taskbar, and executable brand consistency
- **WHEN** the user launches `玄枢.exe` or views the desktop application window
- **THEN** the titlebar brand label, OS window title, and taskbar icon display **玄枢** with the crisp transparent-rounded Celestial Pivot icon at all DPI scales without dark square cropping artifacts or data loss.
