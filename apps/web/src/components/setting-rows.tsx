import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldDescription, FieldLabel, FieldTitle } from '@/components/ui/field';
import { SidebarGroupLabel } from '@/components/ui/sidebar';

/*
 * „Einstellungen“ as rows (the user, 2026-12-22): each group a card, its rows 32px high with a line
 * between them (`SETTING_LINES`).
 */

/**
 * A group of settings: its name one row high, as over the side bar's pins, its rows in a card
 * under it (`SETTING_GROUPS`: the room to the next). `id` is what the page's side nav and `#…` go to.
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
      {/* Level with the words in the card. */}
      <div className="px-1">
        <SidebarGroupLabel elementType="h2">{title}</SidebarGroupLabel>
      </div>
      <Card size="sm">
        <CardContent className={SETTING_LINES}>{children}</CardContent>
      </Card>
    </section>
  );
}

/** The groups under each other: the card holds each together, little room is enough between them. */
export const SETTING_GROUPS = 'flex flex-col gap-4';

/** Rows under each other with a line between them – a list inside a group's card has them too. */
export const SETTING_LINES = 'flex flex-col divide-y *:py-2 *:first:pt-0 *:last:pb-0';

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
    <div className="flex flex-col gap-1">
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

/** A row of words under a setting (`hint`) or a group's title. */
export function SettingHint({ id, children }: { id?: string | undefined; children: ReactNode }) {
  return (
    <FieldDescription id={id} className="flex min-h-8 items-center">
      {children}
    </FieldDescription>
  );
}
