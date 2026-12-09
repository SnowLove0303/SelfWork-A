# mindmap-rel-label-collision-avoidance Specification

## ADDED Requirements

### Requirement: Label-Aware Obstacle Avoidance and Dynamic Along-Curve Placement
Auto-routed relationship curves and angled polylines MUST estimate the real bounding box of their text label from text length and font size, treat label overlap against ANY node card (including source, target, central, and neighboring nodes) as a high-priority collision, and place the label at the nearest unobstructed point along the path or switch to a wider bypass arc so neither the line nor its label overlaps any node card.

#### Scenario: Vertical skip relationship next to a central topic avoids label overlap
- **GIVEN** a central topic card positioned closely to the left of a column of three vertically stacked branch cards, and an auto-routed relationship connecting the top and bottom branches with a multi-character label
- **WHEN** `routeRelationshipGeometry` computes the curve and label anchor
- **THEN** both `collisionCount` and `labelCollisionCount` MUST equal `0`, and the estimated label bounding box MUST NOT intersect the central topic card, the middle branch card, or either endpoint card

#### Scenario: Longer or larger-font labels expand clearance automatically
- **GIVEN** a relationship with a long label or elevated `fontSize`
- **WHEN** `routeRelationshipGeometry` evaluates candidate curves and label positions
- **THEN** the label collision box and exported SVG `bounds` MUST scale proportionally with the label text width and `fontSize` rather than using a fixed small width
