import type { ReactNode } from 'react';
import { Field, FieldDescription, FieldLabel, FieldTitle } from '@/components/ui/field';
import { SidebarGroupLabel } from '@/components/ui/sidebar';

/*
 * „Einstellungen“ as rows (the user, 2026-12-22): on the row grid as every list – 32px, 4px apart,
 * no cards, no separators (design-system.md).
 */

/**
 * A group of settings: its name one row high, as over the side bar's pins, its rows under it; one
 * row free to the next group (`SETTING_GROUPS`). `id` is what the page's side nav and `#…` go to.
 */
export function SettingGroup({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="flex scroll-mt-4 flex-col gap-1">
      <SidebarGroupLabel elementType="h2">{title}</SidebarGroupLabel>
      {children}
    </section>
  );
}

/** The groups under each other: a row (32px and its two gaps) free between them, on the grid. */
export const SETTING_GROUPS = 'flex flex-col gap-10';

/**
 * One setting, one row: its name and, at the row's end, what one picks or switches. Without the
 * room for both, the control stands in the next row. `hint` only where the name and the choices do
 * not say what follows from it.
 */
export function SettingRow({
  label,
  labelId,
  controlId,
  hint,
  hintId,
  children,
}: {
  label: ReactNode;
  /** The name's id, for a control named by it (`aria-labelledby`). */
  labelId?: string;
  /** The switch the name belongs to: a press on the name turns it. */
  controlId?: string;
  hint?: string;
  hintId?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 px-2">
      <Field orientation="horizontal" className="min-h-8 flex-wrap gap-x-4 gap-y-1">
        {controlId ? (
          <FieldLabel htmlFor={controlId} className="min-h-8 items-center">
            {label}
          </FieldLabel>
        ) : (
          <FieldTitle id={labelId} className="min-h-8 min-w-0">
            {label}
          </FieldTitle>
        )}
        {children}
      </Field>
      {hint && <SettingHint id={hintId}>{hint}</SettingHint>}
    </div>
  );
}

/** What a row says instead of offering a choice: a number, a name one may not change. */
export function SettingValue({ children }: { children: ReactNode }) {
  return <span className="min-w-0 text-sm text-muted-foreground tabular-nums">{children}</span>;
}

/** A row of words under a setting (`hint`) or a group's title, there in a `px-2` as the rows have. */
export function SettingHint({ id, children }: { id?: string | undefined; children: ReactNode }) {
  return (
    <FieldDescription id={id} className="flex min-h-8 items-center">
      {children}
    </FieldDescription>
  );
}
