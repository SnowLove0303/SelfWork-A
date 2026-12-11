import React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn.ts';
import { decodeSelectValue, encodeSelectValue } from '../../utils/selectValue.ts';

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOptionItem[];
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  triggerClassName?: string;
  contentClassName?: string;
  testId?: string;
}

export const Select: React.FC<SelectProps> = ({
  value,
  onValueChange,
  options,
  placeholder = '请选择',
  ariaLabel,
  id,
  disabled = false,
  triggerClassName,
  contentClassName,
  testId,
}) => {
  const encodedValue = encodeSelectValue(value);

  return (
    <SelectPrimitive.Root
      value={encodedValue}
      onValueChange={(next) => onValueChange(decodeSelectValue(next))}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        data-testid={testId}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-8 w-full items-center justify-between gap-2 rounded-control vk-input px-2.5 text-ui-sm text-fg-primary focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-w-0',
          triggerClassName
        )}
      >
        <span className="truncate text-left flex-1 min-w-0">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            'z-[140] max-h-60 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-panel vk-surface-popover text-fg-primary shadow-vk-3 animate-view-fade',
            contentClassName
          )}
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((opt) => (
              <SelectPrimitive.Item
                key={encodeSelectValue(opt.value)}
                value={encodeSelectValue(opt.value)}
                disabled={opt.disabled}
                className="relative flex w-full cursor-pointer select-none items-center rounded-item py-1.5 pl-7 pr-2.5 text-ui-sm text-fg-secondary outline-none data-[highlighted]:bg-mist-hover data-[highlighted]:text-fg-primary data-[state=checked]:text-fg-primary data-[state=checked]:font-medium data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
              >
                <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center text-brand-primary">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>
                  <span className="truncate">{opt.label}</span>
                </SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
};
