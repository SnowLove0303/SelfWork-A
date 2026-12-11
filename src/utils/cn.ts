import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'ui-3xs',
            'ui-95',
            'ui-2xs',
            'ui-105',
            'ui-xs',
            'ui-115',
            'ui-sm',
            'ui-md',
            'ui',
            'ui-135',
            'ui-lg',
            'ui-xl',
            'ui-2xl',
            'ui-3xl',
          ],
        },
      ],
      'text-color': [
        {
          text: [
            'fg-primary',
            'fg-secondary',
            'fg-muted',
            'fg-subtle',
            'fg-on-brand',
            'brand-primary',
            'brand-hover',
            'brand-sky',
            'intent-success',
            'intent-success-fg',
            'intent-warning',
            'intent-warning-fg',
            'intent-danger',
            'intent-danger-fg',
            'intent-info',
            'intent-info-fg',
            'intent-violet',
            'intent-violet-fg',
            'intent-amber',
            'intent-amber-fg',
            'intent-gold',
            'intent-gold-fg',
          ],
        },
      ],
      'bg-color': [
        {
          bg: [
            'canvas-chrome',
            'canvas-sidebar',
            'canvas-subtle',
            'canvas-default',
            'canvas-elevated',
            'canvas-card',
            'canvas-active',
            'canvas-inset',
            'canvas-popover',
            'canvas-code',
            'canvas-surface',
            'brand-primary',
            'brand-hover',
            'brand-subtle',
            'brand-soft',
            'mist-hover',
            'mist-active',
            'mist-pressed',
            'intent-success',
            'intent-success-bg',
            'intent-warning',
            'intent-warning-bg',
            'intent-danger',
            'intent-danger-bg',
            'intent-danger-solid',
            'intent-danger-solid-hover',
            'intent-info',
            'intent-violet',
            'intent-violet-bg',
            'intent-amber',
            'intent-gold',
          ],
        },
      ],
      rounded: [
        {
          rounded: [
            'hairline',
            '2xs',
            'xs',
            'micro',
            'item',
            'control',
            'track',
            'panel',
            'soft',
            'surface',
            'modal',
            'dialog',
          ],
        },
      ],
    },
  },
});

/**
 * Merges conditional Tailwind class strings with conflict resolution for custom SelfWork tokens.
 */
export function cn(...inputs: ClassValue[]): string {
  return customTwMerge(clsx(inputs));
}
