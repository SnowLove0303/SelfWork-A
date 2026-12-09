import React from 'react';
import { STICKER_BY_ID } from './stickerCatalog.ts';

export const MindMapStickerGlyph: React.FC<{
  stickerId: string;
  size?: number;
  className?: string;
}> = ({ stickerId, size = 20, className = 'shrink-0' }) => {
  const spec = STICKER_BY_ID.get(stickerId);
  if (!spec) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      data-mindmap-sticker={stickerId}
      className={className}
      aria-label={spec.label}
      dangerouslySetInnerHTML={{ __html: spec.svgInner }}
    />
  );
};
