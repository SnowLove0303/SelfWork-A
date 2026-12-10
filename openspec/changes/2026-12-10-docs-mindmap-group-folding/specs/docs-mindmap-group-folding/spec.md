## ADDED Requirements

### Requirement: Per-MindMap Collapsible Folder Grouping in DocsView Sidebar
Inside the `导图关联文档` section of `DocsView`, linked node documents MUST be grouped by their source MindMap (`mindmapDocId`) into independently collapsible folders that default to collapsed, preserving expand/collapse state across sessions and auto-expanding on search.

#### Scenario: Multiple MindMaps collapse independently under 导图关联文档
- **WHEN** a user has linked node documents belonging to two or more MindMaps and opens `导图关联文档` in `DocsView`
- **THEN** each MindMap renders as a clickable collapsible folder row showing its title and document count, starting collapsed by default
- **AND** clicking a MindMap folder toggles only that MindMap's child documents without expanding sibling MindMaps

#### Scenario: Searching auto-expands matching MindMap folders
- **WHEN** the user types a keyword into the `DocsView` sidebar search input matching a MindMap title or linked node document
- **THEN** `导图关联文档` and every matching MindMap folder expand automatically to reveal matching documents
