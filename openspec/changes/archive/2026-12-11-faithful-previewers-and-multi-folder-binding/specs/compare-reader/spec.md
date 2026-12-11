# compare-reader Specification

## MODIFIED Requirements

### Requirement: Integrated Folder Explorer & Path-Bound Pane Carousel
The module SHALL embed a collapsible folder Explorer with direct path navigation, pinned/recent directories, format filtering, and explicit per-pane independent folder assignment (`栏1`..`栏N` each capable of binding a distinct directory path), while each pane supports `< Prev / Next >` sequential file stepping across its own bound directory.

#### Scenario: Stepping through a 3-document folder inside Pane 2
- **WHEN** a user binds a directory containing 3 supported documents (e.g., `feedback_a.docx`, `spec_b.pdf`, `bom_c.xlsx`) to Pane 2 while ignoring Office lock files (`~$*.docx`)
- **THEN** Pane 2 SHALL display `folder / (1 / 3)` with the first file rendered, and clicking `Next >` twice SHALL transition deterministically to `2 / 3` and `3 / 3` while keeping Pane 1 unchanged.

#### Scenario: Empty or invalid directory boundary handling
- **WHEN** a user enters a nonexistent path or binds a directory containing zero supported documents
- **THEN** the Explorer and pane state SHALL emit a structured non-fatal diagnostic message without crashing or discarding previously valid pinned panes, offering filter relaxation or directory re-selection.

#### Scenario: Independent multi-folder binding across Pane 1 and Pane 2
- **WHEN** a user binds Folder A (`dirA` containing 2 files) to Pane 1 and binds a distinct Folder B (`dirB` containing 3 files) to Pane 2—either via Explorer per-pane target pills, pane header folder picker, or pane folder path bar
- **THEN** Pane 1 SHALL display `dirA 1/2`, Pane 2 SHALL display `dirB 1/3`, and stepping `Next >` in Pane 2 SHALL advance only Pane 2 (`2/3`) without altering Pane 1's bound directory or active file.

#### Scenario: Unified empty-pane folder binding flow
- **WHEN** the user clicks "绑定文件夹切换" inside an empty `ComparePane`
- **THEN** it SHALL invoke the unified `onBindFolderToPane(pane.id)` handler (native directory dialog on Tauri desktop, or browser directory import fallback in Web Preview) consistently with the pane header folder icon.

### Requirement: Multi-Format Decoders & L3 Legacy `.doc` Bridge
All supported file types (`.md`, `.txt`, `.docx`, `.pdf`, `.xlsx`, `.xls`, `.csv`, legacy `.doc`, and internal SelfWork documents) SHALL be dispatched via a declarative L1 format registry to L3 decoders producing a unified `ReadableDocumentView`, preserving **original binary bytes (`binaryData`)** for faithful open-source visual previewers alongside extracted searchable/diffable text & tabular indices.

#### Scenario: Scanned image-only PDF and unavailable `.doc` converter fallback
- **WHEN** a PDF contains zero extractable text characters OR a legacy `.doc` is opened on a host without Word/WPS/LibreOffice
- **THEN** the PDF viewer SHALL render pages visually while disabling character-level Diff with an explicit scan notice, and the `.doc` viewer SHALL present a structured fallback view with extracted readable text snippets (if any) and an action to reveal/open via the OS shell rather than failing silently.

#### Scenario: Faithful `.docx`, `.xlsx`, and `.pdf` TextLayer rendering
- **WHEN** a user opens a `.docx`, `.xlsx`/`.xls`/`.csv`, or `.pdf` file in any pane under default View mode
- **THEN** `.docx` (and converted `.doc`) SHALL render via `docx-preview` preserving Word page geometry, tables, borders, and styles; `.xlsx`/`.xls`/`.csv` SHALL render via `@js-preview/excel` preserving merged cells, column widths, and cell styling; and `.pdf` SHALL render canvas pages overlaid with an aligned `pdfjs-dist` `TextLayer` supporting text selection and search highlight marks.
