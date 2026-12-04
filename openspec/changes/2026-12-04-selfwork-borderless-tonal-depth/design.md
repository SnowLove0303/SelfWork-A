# Design: Borderless Tonal Depth & Workflow Combo Card Declutter

## 1. Axiom 85 Universality & L0-L4 Layering
- Pure `L1` CSS surface/button primitives (`globals.css`) + `L4` presentation updates across workbench views; zero `L2` logic or Rust/SQLite mutations.
- **4D Proof**: Borderless tonal elevation, ghost toolbar controls, and recessed add-slots are domain-agnostic desktop primitives applied uniformly across Launcher, Tasks, MindMap, Telemetry, and Docs/Database.

## 2. Axiom 92 Concrete Examples
- **Positive Example (Workflow Combo Card `MSDS`)**: Drops from 8 nested bordered rectangles to 1 soft tonal card shell (`border-white/[0.045]` + top specular + soft drop shadow), borderless subtitle (`屏幕 2 · 四分屏`), 1 interactive hover-to-stop status pill, 2x2 borderless sub-item tiles, and 1 seamless soft footer launch button.
- **Cross-Module Example (MindMap Partition + Launcher Toolbar + Telemetry Header)**: `+ 新建思维导图` and `+ 添加启动项` switch from `border-dashed` to `.vk-tile-add`; secondary toolbar actions (`多选`, `全启动`, `分屏组合`, `分类`, `分区`, Telemetry 4 icons) switch from boxed `.vk-btn` to `.vk-btn-ghost`.
- **Boundary / Anti-Example**: Keyboard `:focus-visible`, input `:focus` ring, and modal/popover outer rims retain clear contrast so accessibility never degrades.
