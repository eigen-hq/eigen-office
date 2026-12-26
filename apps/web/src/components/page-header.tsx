import type { ReactNode } from 'react';
import { LinkButton } from '@/components/ui/button';
import { ArrowLeftIcon } from '@phosphor-icons/react';

/** Page title block: the way back, under it the 28px title (one line, cut off) with its mark. */
export function PageHeader({
  title,
  back,
  leading,
}: {
  /** The page's `<h1>` (28px, `text-2xl`). */
  title: ReactNode;
  /** "← Zurück zu den Projekten" above the title. */
  back: { to: string; label?: string };
  /** Left of the title: avatar, workspace mark, icon. */
  leading: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <LinkButton variant="link" href={back.to} className="w-fit">
        <ArrowLeftIcon data-icon="inline-start" />
        {back.label ?? 'Zurück'}
      </LinkButton>
      <div className="flex items-center gap-3">
        {leading}
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
      </div>
    </div>
  );
}
