import React, { useEffect } from 'react';
import { RotateCcw, RotateCw, X } from 'lucide-react';
import type { MindMapNodeImage } from '../../types/mindmap.ts';

interface MindMapImageLightboxProps {
  image: MindMapNodeImage | null;
  onRotate: (nextRotation: number) => void;
  onClose: () => void;
}

export const MindMapImageLightbox: React.FC<MindMapImageLightboxProps> = ({
  image,
  onRotate,
  onClose,
}) => {
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;
  const rotation = image.rotation ?? 0;

  return (
    <div
      data-testid="mindmap-image-lightbox"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-black/80 backdrop-blur-sm select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-4 max-w-[88vw] max-h-[88vh]"
      >
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full vk-surface-popover text-xs">
          <span className="text-fg-secondary max-w-crumb-max truncate">{image.name || '图片预览'}</span>
          <div className="w-px h-3.5 bg-border-default" />
          <button
            type="button"
            data-testid="lightbox-rotate-btn"
            onClick={() => onRotate((rotation + 90) % 360)}
            className="px-2 py-0.5 rounded hover:bg-mist-hover text-fg-primary flex items-center gap-1"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>旋转 90°</span>
          </button>
          <button
            type="button"
            onClick={() => onRotate(0)}
            className="px-2 py-0.5 rounded hover:bg-mist-hover text-fg-secondary flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>重置</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-mist-hover text-fg-muted hover:text-fg-primary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <img
          src={image.dataUrl}
          alt={image.name || ''}
          style={{ transform: `rotate(${rotation}deg)` }}
          className="max-w-[82vw] max-h-[72vh] rounded-lg object-contain transition-transform duration-200 border border-white/10"
        />
      </div>
    </div>
  );
};
