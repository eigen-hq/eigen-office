import type { ComponentPropsWithRef, KeyboardEvent } from 'react';
import { Toolbar as ToolbarPrimitive } from 'react-aria-components';
import { isTextTarget } from '@/lib/dom';
import { GlassPanel, type GlassPanelTone } from './GlassPanel';
import { ButtonGroupSeparator } from '@/components/ui/button-group';
import { cn } from '@/lib/utils';

export interface ToolbarProps extends Omit<ComponentPropsWithRef<'div'>, 'role'> {
  /** Accessible name, e.g. "Werkzeuge (Tab wechselt)" or "Ansicht". */
  label?: string;
  /**
   * `toolbar` (default) for a set of tools, `group` for a small related set (view switch),
   * `false` for a plain pill without a role (e.g. session or revision controls).
   */
  role?: 'toolbar' | 'group' | false;
  tone?: GlassPanelTone;
}

/** What steps with the arrows itself – the tool bar leaves its keys to it. */
const OWN_ARROWS = [
  'toolbar',
  'group',
  'radiogroup',
  'tablist',
  'listbox',
  'menu',
  'menubar',
  'grid',
  'tree',
  'slider',
  'spinbutton',
  'combobox',
  'dialog',
]
  .map((role) => `[role="${role}"]`)
  .concat('[data-popover-panel]', '[data-row-arrows]', 'select')
  .join(', ');

/**
 * Glass control pill holding a row of controls (`p-1`, `gap-1`), separated by `ToolbarDivider`.
 * `role="toolbar"` is React Aria's Toolbar: ← → (↑ ↓ in a `flex-col` one) step through its
 * buttons. Only there: not in a field or a control that steps by itself, not with a modifier
 * (shortcuts), and Tab goes on through every control as before (React Aria's Tab would jump past
 * the bar; the editor's „Tab wechselt“ tool bars). `group`/`false` stay a plain pill. Other props
 * (e.g. an `onMouseDown` that keeps the focus off the tools) pass through.
 */
export function Toolbar({ label, role = 'toolbar', tone, className, ref, ...props }: ToolbarProps) {
  const classes = cn('flex items-center gap-1 p-1', className);
  if (role !== 'toolbar') {
    return (
      <GlassPanel
        ref={ref}
        role={role === false ? undefined : role}
        aria-label={label}
        tone={tone}
        className={classes}
        {...props}
      />
    );
  }
  return (
    <ToolbarPrimitive
      ref={ref}
      aria-label={label}
      orientation={/(^|\s)flex-col(\s|$)/.test(className ?? '') ? 'vertical' : 'horizontal'}
      // React Aria's focus memory (back to the last tool on Tab) goes with its Tab: dropped.
      render={({ onKeyDownCapture, onFocusCapture: _focus, onBlurCapture: _blur, ...aria }) => (
        <GlassPanel
          {...aria}
          {...props}
          tone={tone}
          className={classes}
          onKeyDownCapture={(event: KeyboardEvent<HTMLDivElement>) => {
            props.onKeyDownCapture?.(event);
            const target = event.target as Element;
            if (
              event.key === 'Tab' ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              isTextTarget(target) ||
              target.closest(OWN_ARROWS) !== event.currentTarget
            )
              return;
            onKeyDownCapture?.(event);
          }}
        />
      )}
    />
  );
}

export interface ToolbarDividerProps {
  /** Height: `sm` 16px (inline in a composer row), `md` 20px (default, toolbar pills). */
  size?: 'sm' | 'md';
  /** `strong` (default): `hairline-strong`; `subtle`: `hairline` (busy panels). */
  tone?: 'strong' | 'subtle';
  /** Side margin on top of the toolbar gap: `none`, `sm` 2px (default), `md` 4px. */
  spacing?: 'none' | 'sm' | 'md';
  className?: string;
}

/** The 1px vertical line between control groups: shadcn's button-group separator. */
export function ToolbarDivider({
  size = 'md',
  tone = 'strong',
  spacing = 'sm',
  className,
}: ToolbarDividerProps) {
  return (
    <ButtonGroupSeparator
      className={cn(
        'aria-[orientation=vertical]:self-center',
        size === 'sm' ? 'h-4' : 'h-5',
        tone === 'subtle' && 'bg-border',
        spacing === 'sm' && 'mx-0.5',
        spacing === 'md' && 'mx-1',
        className,
      )}
    />
  );
}
