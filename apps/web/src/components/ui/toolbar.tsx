import type { ComponentPropsWithRef, KeyboardEvent } from 'react';
import { Toolbar as ToolbarPrimitive } from 'react-aria-components';
import { isTextTarget } from '@/lib/dom';
import { Card } from '@/components/ui/card';
import { ButtonGroupSeparator } from '@/components/ui/button-group';
import { cn } from '@/lib/utils';

/*
 * A row of tools in a pill: React Aria's Toolbar in shadcn's way – shadcn has no tool bar of its
 * own (the aria-nova registry, 2026-12-18), so the pill is its card and the line between groups
 * its button group's separator.
 */

type ToolbarProps = Omit<ComponentPropsWithRef<'div'>, 'role'> & {
  /**
   * `toolbar` (default) for a set of tools, `group` for a small related set (view switch),
   * `false` for a plain pill without a role (e.g. session or revision controls).
   */
  role?: 'toolbar' | 'group' | false;
  /** Without the pill: its groups are frames themselves (`ButtonGroup`, `ToggleGroup`). */
  bare?: boolean;
};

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
 * shadcn's card holding a row of controls (`p-1`, `gap-1`), separated by `ToolbarSeparator`.
 * `role="toolbar"` is React Aria's Toolbar: ← → (↑ ↓ in a `flex-col` one) step through its
 * buttons. Only there: not in a field or a control that steps by itself, not with a modifier
 * (shortcuts), and Tab goes on through every control as before (React Aria's Tab would jump past
 * the bar; the editor's „Tab wechselt“ tool bars). `group`/`false` stay a plain pill. Other props
 * (e.g. an `onMouseDown` that keeps the focus off the tools) pass through.
 */
function Toolbar({ role = 'toolbar', bare = false, className, ref, ...props }: ToolbarProps) {
  const Box = bare ? 'div' : Card;
  // shadcn's card as a box only: no padding, gap or column of its own, nothing clipped (a focus
  // ring at its edge).
  const classes = cn(
    'flex flex-row items-center gap-1',
    !bare && 'overflow-visible p-1',
    className,
  );
  if (role !== 'toolbar') {
    return (
      <Box
        ref={ref}
        data-slot="toolbar"
        role={role === false ? undefined : role}
        className={classes}
        {...props}
      />
    );
  }
  return (
    <ToolbarPrimitive
      ref={ref}
      aria-label={props['aria-label']}
      orientation={/(^|\s)flex-col(\s|$)/.test(className ?? '') ? 'vertical' : 'horizontal'}
      // React Aria's focus memory (back to the last tool on Tab) goes with its Tab: dropped.
      render={({ onKeyDownCapture, onFocusCapture: _focus, onBlurCapture: _blur, ...aria }) => (
        <Box
          {...aria}
          {...props}
          data-slot="toolbar"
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

/** The 1px line between control groups: shadcn's button group separator, as it ships. */
function ToolbarSeparator({
  className,
  ...props
}: ComponentPropsWithRef<typeof ButtonGroupSeparator>) {
  return <ButtonGroupSeparator data-slot="toolbar-separator" className={className} {...props} />;
}

export { Toolbar, ToolbarSeparator };
export type { ToolbarProps };
