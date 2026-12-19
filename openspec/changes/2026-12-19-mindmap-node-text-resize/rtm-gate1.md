# Gate 1 立案：思维导图节点长文本显示与自由拉伸

> 日期：2026-12-19 · 状态：**停等确认（未授权施工）** · 依据：玄枢源码直读 + REA 静态标准物核查（Xmind app.asar）
> 原则：本文件只立案与澄清，不含实现细节授权；确认后走 Gate 2 再施工。

## 1. 用户原话（100% 留存）

> 先不管这个了，先看到思维导图，思维导图这里，当一个节点写的内容多了之后，构八的不会自动换行，或者人工也无法换行，内容框也不会自动延申，以及节点对应的 notion 也是，无法看全内容；另外无法自由拉伸很麻烦，围绕框的拉伸规则问题，你去 REA Xmind 就知道了

拆解为两类诉求：

1. **长文本显示**：节点内容多时既不自动换行、人工也无法换行，内容框不自动延伸；节点备注（Notion 对应面）同样看不全。
2. **自由拉伸**：节点无法自由拉伸，围绕节点框的拉伸规则需对标 Xmind。

## 2. 源码直读结论（玄枢现状）

| 环节 | 现状（证据） | 影响 |
|---|---|---|
| 显示态标题 | 无显式换行、无 `fixedWidth` 时走 `truncate` 单行截断 — [MindMapNodeCard.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L886-L894) | 长标题被截断，看不全 |
| 编辑态 | textarea 用镜像 span 同步高度（`whitespace-pre-wrap break-words`）— [MindMapNodeCard.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L829-L870)；`Enter` 提交、`Shift+Enter` 换行 — [handleKeyDown](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L298-L305) | 编辑中可换行，但框高由布局决定，不随草稿自由延伸 |
| 布局测量 | `getNodeDimensions` 按显式 `\n` 分行估算行数；编辑期草稿经 `liveTextOverrides` 注入布局 — [layout.ts](file:///F:/App%20Location/SelfWork/src/components/mindmap/layout.ts#L302-L430)、[MindMapCanvas.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L507-L560) | 草稿能驱动重排，但行数估算依赖字符估宽，且宽度封顶 |
| 宽度上限 | `maxCardW = fixedW ?? 480`，`fixedWidth` 只能在样式面板手填数值 — [layout.ts](file:///F:/App%20Location/SelfWork/src/components/mindmap/layout.ts#L392-L396) | 长文本要么横向无限长、要么被 480 截断，无中间态自由拉伸 |
| 节点拉伸手柄 | **节点本身没有 8 向拉伸手柄**；只有图片右下角等比缩放 — [MindMapNodeCard.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L691-L723)；8 向手柄存在于分区（Zone）— [MindMapCanvas.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L2998-L3010) | 用户说的「无法自由拉伸」属实：节点框不可直接拖 |
| 备注（Notion 面） | 展开预览 `line-clamp-2` 只给 2 行 — [MindMapNodeCard.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L1056-L1071)；编辑弹层固定 `rows=7`、预览封顶 `max-h-64` — [MindMapPopovers.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapPopovers.tsx#L341-L356) | 长备注看不全，但可滚动/可拉高（`resize-y`） |

补充：标题保存只做 `trim()`，不吞内部换行 — [MindMapNodeCard.tsx](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapNodeCard.tsx#L282-L288)，即 `Shift+Enter` 的换行能保存；问题主要在显示截断、宽度封顶与无拉伸手柄。

## 3. REA / Xmind 核查结论（如实记录）

- 本机 Xmind 为 Electron 应用（`AppData\Local\Programs\Xmind\Xmind.exe`，版本 26.05.01106），已用 REA `open_binary` 打开其 `app.asar` 并完成静态清点（6931 文件），会话已正常关闭。
- **运行时路线受阻**：REA 的原生 UI 观察仅支持 macOS（`unsupported_host`）；Xmind 单实例会吞掉 `--remote-debugging-*` 参数，CDP 9223/9231 两次均未监听，`list_electron_targets` 返回 `endpoint_unreachable`。混淆 chunk 里静态挖到的 `resize` 命中均为动画库/Word 导出，非画布编辑器。
- 因此本轮**没有取得 Xmind 运行时像素级标准物**；下节对标采用 Xmind 公认交互行为（节点文本自动换行、编辑框随内容生长、节点可拖角拉伸并在松手后保持尺寸），Gate 2 若需像素级常量再补测（需先绕过单实例或用第二实例方式）。

## 4. 问题清单（验收基线）

- **[ISSUE-MM-01] 长标题单行截断**：无换行、无定宽时标题被 `truncate` 截掉，看不见后文。验收：长标题在节点框内完整可见（自动换行或框体延伸），无省略号丢字。
- **[ISSUE-MM-02] 人工换行不可达/不可见**：`Shift+Enter` 虽可写入换行，但默认单行布局下不可见、且无提示。验收：用户能主动换行并在显示态看到多行；编辑器有明确的换行提示。
- **[ISSUE-MM-03] 编辑框不随内容延伸**：编辑期框高仍由布局估算决定，长草稿被裁剪（`overflow-hidden`）。验收：编辑中框高随行数增长，全部草稿可见可编辑。
- **[ISSUE-MM-04] 宽度 480 硬封顶、无自由拉伸**：长文本只能靠手填 `fixedWidth` 数值。验收：选中节点后可直接拖边/角拉伸改宽（高度随换行自适应），松手保持；拉伸不破坏连线布局重排。
- **[ISSUE-MM-05] 备注看不全**：预览 2 行截断、弹层固定行高。验收：节点上能展开看全备注（或一键展开全文），弹层编辑区随内容增高/可拉伸。

## 5. 隐含期待与理想契约（供裁定）

- `implicitExpectations`：长文本必须「写多少、看得见多少」；拉伸是直接操作（拖角），不是去面板填数字；已有 `fixedWidth` 数据不得丢失或被重置。
- `assumedInterfaces`：节点尺寸应由「内容自适应（默认）」与「用户拉伸后锁定宽度」两态构成；高度始终由内容行数派生，不单独锁定（与 Xmind 行为一致）。
- `executableVerifiers`：单元层 `getNodeDimensions` 尺寸断言（长文本多行、同文本不同定宽行数、拉伸后宽度保持）；交互层节点拉伸手柄存在且拖拽改变 `fixedWidth`；既有思维导图用例全绿（`pnpm check`）。

## 6. 待裁定项（请用户确认）

1. **定宽上限策略**：拉伸后是否保留 480 上限，还是允许拉到任意宽（如 800）？建议：上限放宽并做成 L1 策略，不写死在布局里。
2. **高度是否可单独拉伸**：建议高度不单独锁（始终按行数自适应），只锁宽度——是否接受？
3. **备注展开方式**：节点上直接展开全文（框变高）还是点开大弹层看全文？建议两者都要：预览区可展开，弹层可拉伸。
4. **存量 `fixedWidth` 节点**：拉伸手柄拖动直接改写该值（松手保持），不新增字段——是否接受？
5. **Xmind 像素级对标**：本轮 REA 运行时受阻，是否接受先按公认行为施工、像素常量后续补测？

## 7. 分层预判（供 Gate 2）

- 尺寸规则（最小/最大宽、行数估算、定宽语义）：L1 策略 + L2 纯算法测量，Class D（通用测量原语缺失）方向。
- 拉伸手柄交互拖拽：L4 画布层，写回既有 `fixedWidth` 字段，不新增冗余状态。
- 备注弹层增高：L4 呈现层。

---

**停等点**：请确认第 6 节五项取舍（可逐项回复数字选项）。确认后进入 Gate 2（OpenSpec 立法 + 双清单授权），批准前不改任何源码。

## 8. 用户裁定（2026-12-19，Gate 1 通过）

1. **定宽上限策略**：放宽上限（如 800）并做成 L1 策略，不写死布局。
2. **高度是否可单独拉伸**：只锁宽度，高度始终随换行行数自适应。
3. **备注展开方式**：两者都要——节点上可展开全文，弹层编辑区也可拉伸增高。
4. **存量 `fixedWidth` 节点**：拖动直接改写现有 `fixedWidth`，松手保持，不新增字段。
5. **Xmind 像素级对标**：先按 Xmind 公认行为施工（自动换行、编辑框生长、拖角拉伸保持），像素常量后续补测回写。

> 状态更新：Gate 1 已通过，进入 Gate 2 立法；批准前不改源码。
