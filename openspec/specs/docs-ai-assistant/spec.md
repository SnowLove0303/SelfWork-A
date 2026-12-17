# docs-ai-assistant Specification

## Purpose
Provide an in-app, OpenAI-compatible AI assistant for the Docs module of SelfWork with secure OS-backed credential storage, multi-turn interactive streaming, deterministic document/content discovery, and preview-confirmed atomic editing with undo and local audit logging.

## Requirements

### Requirement: In-App OpenAI-Compatible Provider Gateway and Secure Key Storage (REQ-DOCS-AI-01)
The application SHALL provide a Docs AI provider configuration (default preset OpenCode Go with base URL `https://opencode.ai/zen/go/v1`, custom OpenAI-compatible base URL support, model selection using raw IDs returned by `GET /models`, connectivity test) and SHALL route model requests through a local Rust gateway with streaming and cancellation. The API key SHALL be stored only via OS-protected credential storage (Windows DPAPI) outside the repository, SHALL NOT be returned to the frontend after saving, and SHALL NOT appear in localStorage, logs, error messages or exports.

#### Scenario: Configure and test OpenCode Go connectivity
- **WHEN** the user saves a valid base URL, API key and model in Settings → AI and runs connectivity test
- **THEN** the gateway calls `GET {baseUrl}/models` with Bearer auth, reports success with model count/latency, and returns a public config with `hasApiKey=true` and no raw key

#### Scenario: Missing or rejected key degrades safely
- **WHEN** no key exists or the provider returns 401/403/429/5xx/timeout
- **THEN** the UI shows a recoverable normalized error (`missing_api_key`, `auth_failed`, `rate_limited`, `provider_error`, `timeout`, `network_error`) with no key leakage and the document content remains unchanged

#### Scenario: Streaming chat with stop
- **WHEN** a chat request streams content deltas and the user clicks stop
- **THEN** partial assistant text is preserved, the Rust cancellation flag stops further chunks, and no document write occurs

### Requirement: Notion AI Capability Mapping and Scope Boundary (REQ-DOCS-AI-02, REQ-DOCS-AI-03)
The Docs AI implementation SHALL cover the Notion AI-mapped capabilities marked P1 in `design.md` (interactive panel, inline selection actions, `/ai` block generation, find document, find content, controlled edit tools, table cell AI fill preview) and SHALL NOT modify Mindmap, Tasks, Launcher or Compare behavior. P2/P3 capabilities (refreshable summary block, database collection autofill, custom instruction manager, cross-document research agent, automation hooks) SHALL remain extension points only.

#### Scenario: Out-of-scope modules unaffected
- **WHEN** the feature is implemented and verified
- **THEN** existing Mindmap/Tasks/Launcher/Compare tests and behaviors remain unchanged, and only Docs-related files plus the new AI settings section are modified

### Requirement: Interactive Multi-Turn AI Experience (REQ-DOCS-AI-06)
The Docs module SHALL provide a toggleable AI panel with multi-turn conversation, current document/selection context awareness, streamed output, stop and retry, tool-step timeline, clarification when information is insufficient or ambiguous, follow-up refinement, session history persistence (bounded and clearable), and quick actions. The panel SHALL present a compact configure prompt when no API key exists.

#### Scenario: Multi-turn clarification, preview, apply, follow-up and undo
- **WHEN** the user sends a task inside Docs, the assistant asks a clarifying question or shows candidates, the user answers or selects a candidate, a preview is shown, the user confirms, and later asks for a refinement or clicks undo
- **THEN** each step is visible in the same conversation, no document changes before confirmation, changes are persisted after confirmation, and undo restores the pre-apply blocks

#### Scenario: Stop and retry preserve document
- **WHEN** generation is stopped or fails mid-stream
- **THEN** partial message text is kept with a stopped/error status, a retry action is available, and document blocks are byte-for-byte unchanged

### Requirement: Locate Target Document Across the Local Library (REQ-DOCS-AI-07)
The system SHALL resolve target documents from current-document context, explicit document/page ID, title hints, heading/body content hints, tags and recency, excluding deleted documents (trash) and respecting partition scope. Results SHALL include match reason codes and snippets. Multiple ambiguous candidates SHALL be presented as selectable cards; no match SHALL report not-found and only create a document after explicit confirmation.

#### Scenario: Unique high-confidence document match
- **WHEN** the user asks to edit a document whose title/body uniquely matches one non-deleted document
- **THEN** the assistant resolves that document with match reasons and uses its page ID for subsequent read/find/edit tools

#### Scenario: Multiple candidate documents require selection
- **WHEN** the library contains two or more similar candidate documents (e.g. same title in different partitions or similar titles)
- **THEN** the tool returns scored candidates with titles, partition, snippet and reason codes, the UI renders selectable candidate cards, and no edit proposal targets an unconfirmed document

#### Scenario: Missing document requires confirmation to create
- **WHEN** no document matches the requested title/topic
- **THEN** the assistant reports not found; creating a new document occurs only through a pending creation proposal confirmed by the user, and rejecting it performs zero writes

#### Scenario: Current document and explicit target preference
- **WHEN** the user refers to "当前文档" or explicitly names/selects a document
- **THEN** the current/explicit document takes priority over general library matches, and edits outside the confirmed target page are rejected by scope validation

### Requirement: Locate Specific Content Anchors (REQ-DOCS-AI-08)
The system SHALL locate content inside a confirmed document using: selection/cursor block, explicit block ID, heading path (multi-level headings), quoted text, list item index, and table row/column/cell (numeric or header-column name). It SHALL return structured matches (block ID, heading path, plain-text range, table row/col, preview). Multiple matches SHALL be marked ambiguous and presented as candidates; no silent first-match edit is allowed.

#### Scenario: Heading path plus list index resolves target block
- **WHEN** a document has a section "风险与对策" containing an ordered list and the assistant locates the 2nd list item in that section
- **THEN** the locator returns the exact list block ID, heading path, and preview, and no candidate from another section is returned unless ambiguous

#### Scenario: Quote appearing in multiple blocks/locations
- **WHEN** the quoted text appears in two blocks (or twice in one block)
- **THEN** the locator returns multiple matches with `ambiguous=true`; editing requires an explicit block ID and occurrence/range, otherwise the edit engine rejects with `TEXT_AMBIGUOUS` and the assistant asks the user

#### Scenario: Table cell by header name and row
- **WHEN** the assistant locates or updates a cell in a table block by column header name and row index
- **THEN** the locator/edit engine resolves the column index from row 0 header and updates only that cell, preserving other rows/columns

### Requirement: Controlled Document Editing Tools with Preview, Confirmation and Undo (REQ-DOCS-AI-08)
The system SHALL expose atomic editing tools via model tool calling: `search_documents`, `read_document`, `find_content`, `read_blocks`, `propose_doc_edits`, `propose_create_document`. Supported edit operations SHALL include text replace/insert/delete, inline format, block insert (from markdown or blocks), block delete/move/type-change, todo checked toggle, table row/col/cell edits, template insertion, page link insertion and comment addition. Every write SHALL go through a proposal preview with target document title, risk level, diff/summary and explicit user confirmation (optional low-risk auto-apply toggle defaults OFF). Applying SHALL persist through the existing docs save path with snapshot history and support one-click undo; rejection/validation failure/cancellation SHALL produce zero document changes.

#### Scenario: Edit proposal apply and undo
- **WHEN** the user confirms an edit proposal replacing one paragraph in the target document
- **THEN** only that block changes, a pre-apply snapshot (including tapping into editor undo stack when active) is recorded, the proposal becomes applied, and undo restores the original blocks and records the action in the local audit log

#### Scenario: Stale proposal rejected
- **WHEN** the document changes between proposal creation and confirmation (signature mismatch)
- **THEN** apply fails with `STALE_TARGET`, no blocks are written, and the UI asks the user to regenerate the proposal

#### Scenario: Scope violation and last-block protection
- **WHEN** a tool attempts to edit a deleted/non-existent page, a block not belonging to the target page, or delete every block
- **THEN** validation fails with a structured error code (`PAGE_NOT_FOUND`, `PAGE_DELETED`, `BLOCK_NOT_IN_PAGE`, `LAST_BLOCK_PROTECTED`, etc.) and zero mutations occur

#### Scenario: Template, page link, todo and table operations
- **WHEN** the assistant proposes inserting a document template, a page link mention, toggling a todo, or editing table rows/columns/cells
- **THEN** the proposal produces the expected structured block/property mutations after confirmation and can be undone

### Requirement: Inline Selection Actions and `/ai` Block Generation (REQ-DOCS-AI-02, REQ-DOCS-AI-06, REQ-DOCS-AI-08)
The Docs editor SHALL expose AI entry points: a selection floating-toolbar AI button, AI quick actions via the context menu, a `/ai` slash-menu item, and typing `/ai <instruction>` followed by Enter in a paragraph. Selection actions SHALL capture the block ID, selected text and occurrence; `/ai` SHALL generate structured blocks (headings, paragraphs, lists, todos, quotes, code, tables, dividers, math) via a proposal that replaces the empty trigger block / inserts after the current block.

#### Scenario: Selection quick action produces preview then replace
- **WHEN** the user selects text in a block and triggers a quick action such as 润色/精简/扩写
- **THEN** the AI panel opens with the selection context pinned, the assistant proposes a `replace_text` edit on that block/occurrence, and the original block changes only after confirmation

#### Scenario: `/ai` generates structured blocks
- **WHEN** the user types `/ai 把本周进展整理成要点和待办` and confirms Enter or selects the AI slash menu item
- **THEN** the assistant generates markdown, converts it into structured DocBlocks (including todo/table when present) in a proposal replacing the empty paragraph, and on confirmation the editor displays and persists those blocks

### Requirement: Document Table AI Fill Preview (REQ-DOCS-AI-02)
The Docs module SHALL support filling document table cells through the same controlled edit tool pipeline (`update_table_cells` / `add_table_row` etc.) with preview, confirmation and undo, without touching unrelated cells or rows.

#### Scenario: Fill selected table cells with confirmation
- **WHEN** the user asks to fill a column or specific cells of a document table block
- **THEN** the assistant locates the table via `find_content`/`read_blocks`, proposes cell updates with before/after preview, and applies them only after confirmation; rejection leaves all cells unchanged

### Requirement: Local Sessions, Audit Logs and Privacy (REQ-DOCS-AI-01, REQ-DOCS-AI-08)
The application SHALL persist AI conversations locally (bounded, clearable) and record a local audit log for apply/reject/undo/create/comment actions (bounded, clearable) displayable in Settings → AI. Model requests SHALL send only the necessary context (system prompt, recent conversation, target document/selection excerpts and tool results) with truncation indicators for long documents. The API key SHALL never be written to localStorage, logs, snapshots or audit records.

#### Scenario: Session history survives reload and is clearable
- **WHEN** the user reloads the app or reopens the AI panel
- **THEN** recent conversations can be restored from local storage and deleted individually or cleared; no API key appears in stored values

#### Scenario: Audit log records document writes
- **WHEN** an edit proposal is applied, rejected, undone, or a document is created via AI
- **THEN** an audit entry (tool, page ID/title, summary, risk, op count, timestamp, result) is appended and visible/clearable in Settings → AI
