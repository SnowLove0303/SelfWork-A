# Spec Delta

## REMOVED Requirements

### Requirement: Document editor bottom placeholder

The block editor previously rendered a full-width placeholder button below the last block inviting a click to append a paragraph. This element is removed entirely; paragraph creation remains available through block-level Enter, block menus, and the `/` shortcut menu, and no click-append surface exists below the last block.

#### Scenario: No placeholder below last block
- **WHEN** a document with one or more blocks is open in the editor
- **THEN** no "点击此处添加新段落" placeholder button is rendered below the last block

#### Scenario: Append paragraph still works
- **WHEN** the user presses Enter in the last block, uses a block insert menu, or opens the `/` shortcut menu
- **THEN** a new paragraph/block is created as before
