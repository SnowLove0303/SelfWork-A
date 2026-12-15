# mindmap-drag-crisp-rendering Specification

## Purpose
Keep MindMap canvas panning, wheel-zoom alignment, and rigid topic-group dragging vector-sharp by aligning transforms to 2D integer pixels without frozen `will-change: transform` GPU texture promotion.

## Requirements

### Requirement: Crisp Pixel-Aligned Canvas Pan & Node Drag Without GPU Raster Blur
MindMap canvas panning, wheel-zoom pan alignment, and rigid topic-group dragging MUST NOT promote `will-change: transform` or 3D `translate3d` raster layers inside scaled viewport containers, and MUST snap active visual offsets to crisp integer coordinates matching post-drop placement so text and SVG paths remain sharp throughout drag gestures.

#### Scenario: Dragging canvas pan or rigid topic tree preserves 2D pixel-aligned transform without `will-change: transform`
- **WHEN** the user pans the MindMap canvas or drags a main/floating topic group at any supported zoom level
- **THEN** `viewportTransformRef` and the active rigid group emit crisp 2D `translate(Xpx, Ypx)` transforms with integer-snapped coordinates and empty `willChange`
- **AND** releasing the pointer commits the identical integer coordinates with `0px` drop bounce

#### Scenario: Wheel zoom-to-cursor keeps pan coordinates pixel-aligned
- **WHEN** the user scrolls to zoom around the cursor (`onZoomChange`)
- **THEN** the resulting viewport `pan` coordinates are integer-snapped via `snapViewportOffset` so resting and subsequent drag frames never begin from sub-pixel offsets
