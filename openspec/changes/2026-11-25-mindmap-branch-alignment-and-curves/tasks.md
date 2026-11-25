# Tasks: 分支水平绝对对齐与 Xmind 级连线几何优化 (`2026-11-25-mindmap-branch-alignment-and-curves`)

> **单焦点执行锁纪律**：同一时刻严格仅有 1 个任务处于 `[-]` 状态，每步均须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 重构 `layout.ts` 中心对齐算法与分支路径几何（含下划线锚点、圆角折线、零误差纯平直线），并在 `mindmap-treeOps.test.mjs` 增加严格几何断言测试 (`branch:layout-and-curves`)**
  - **范围**：`src/components/mindmap/layout.ts`、`scripts/mindmap-treeOps.test.mjs`。
  - **实测验证**：`node "scripts/mindmap-treeOps.test.mjs"` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 升级 `MindMapCanvas.tsx` 分支线条级联线宽与渐细带锚点对齐，并通过构建验证与重启更新 `SelfWork.exe` (`branch:canvas-and-release`)**
  - **范围**：`src/components/mindmap/MindMapCanvas.tsx`。
  - **实测验证**：`node "scripts/mindmap-treeOps.test.mjs"` Exit 0、`pnpm check` Exit 0、`pnpm tauri build --no-bundle` Exit 0、OpenSpec `--strict` Exit 0、VS Code 检阅与更新运行 `SelfWork.exe`。
