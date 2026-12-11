import React from 'react';
import { cn } from '../../utils/cn.ts';

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'icon';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: 'vk-btn rounded-control',
  primary: 'vk-btn-primary rounded-control font-medium',
  ghost: 'vk-btn-ghost rounded-control',
  danger:
    'rounded-control bg-intent-danger-bg border border-intent-danger-border text-intent-danger-fg hover:bg-intent-danger/20 font-medium transition-colors',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-ui-xs',
  sm: 'h-7 px-2.5 text-ui-sm',
  md: 'h-8 px-3 text-ui-sm',
  icon: 'h-7 w-7 p-0 inline-flex items-center justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = 'Button';
