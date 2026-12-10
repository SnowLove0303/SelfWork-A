## ADDED Requirements

### Requirement: Direct Native BlockEditor Mounting Without Intermediate Starter UI
In `并排` (`split`) and `文档` (`doc`) modes, selecting any MindMap node (whether it has an existing persisted document or not) MUST immediately mount SelfWork's native `BlockEditor` UI directly, with zero intermediate `<textarea>` starter boxes and zero duplicate stacked header bars above `BlockEditor`'s 49px header.

#### Scenario: Selecting an unbound node in Split mode mounts native BlockEditor with zero DB writes
- **WHEN** the user switches to `并排` mode and clicks an unbound MindMap node
- **THEN** the right pane immediately displays SelfWork's native `BlockEditor` (`[data-testid="doc-block-editor"]`) with the node's title as the editable H1 heading and a ready-to-type block canvas
- **AND** zero `doc_pages` or `mindmap_doc_links` rows are persisted while the user only browses without entering content

#### Scenario: First real edit in native BlockEditor transparently materializes the bound document
- **WHEN** the user types content or inserts a block inside the native `BlockEditor` of an unbound MindMap node
- **THEN** the system silently creates and binds the `DocPage` (`partitionId: 'part_mindmap_docs'`) and `mindmap_doc_links` row using the same deterministic `page.id`
- **AND** `BlockEditor` does not unmount or lose cursor focus, and the MindMap node displays its compact document badge

### Requirement: Integrated Document Tab with MindMap Outline Navigation (Option A)
Switching to the `文档` (`doc`) tab MUST present a full-width native `BlockEditor` alongside the left docked MindMap outline tree (`大纲导航`), enabling continuous node-to-node reading and authoring without leaving `文档` mode.

#### Scenario: Switching to Doc tab auto-opens left MindMap outline tree and switches docs on click
- **WHEN** the user switches from `导图` or `并排` to `文档` mode
- **THEN** the left `大纲导航` tree opens automatically with bound-document indicators on authored nodes, and the right stage displays the selected node's full-width native `BlockEditor`
- **AND** clicking another node in the left outline tree flushes any pending edits and switches the right `BlockEditor` to that node's document
