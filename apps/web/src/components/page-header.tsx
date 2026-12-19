import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { LinkButton } from '@/components/ui/button';

interface PageHeaderProps {
  /** The page's `<h1>` (28px, `text-2xl`). */
  title: ReactNode;
  /** Line under the title (14px). */
  subtitle?: ReactNode;
  /** "← Zurück zu den Projekten" above the title. */
  back?: { to: string; label?: string };
  /** Left of the title: avatar, workspace mark, icon. */
  leading?: ReactNode;
  /** Right end of the title row. */
  actions?: ReactNode;
  /** One line, cut off with an ellipsis (names that can be long). */
  truncate?: boolean;
  /** `center`: centred block (onboarding welcome). */
  align?: 'start' | 'center';
  /** Layout only (page padding); the look comes from the props. */
  className?: string;
}

/** Page title block: optional back link, 28px title with leading/actions, subtitle. */
export function PageHeader({
  title,
  subtitle,
  back,
  leading,
  actions,
  truncate = false,
  align = 'start',
  className,
}: PageHeaderProps) {
  const centered = align === 'center';
  const heading = (
    <h1
      className={cn(
        'text-2xl leading-tight font-semibold tracking-tight text-foreground',
        truncate && 'min-w-0 truncate',
      )}
    >
      {title}
    </h1>
  );
  const titleLine =
    leading || actions ? (
      <div className="flex items-center gap-3">
        {leading}
        {heading}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    ) : (
      heading
    );

  const block = subtitle ? (
    <hgroup
      className={cn(
        'flex flex-col',
        centered ? 'gap-2' : 'gap-1',
        centered && 'items-center text-center',
        !back && className,
      )}
    >
      {titleLine}
      <p className="text-sm text-muted-foreground">{subtitle}</p>
    </hgroup>
  ) : back ? (
    titleLine
  ) : (
    <div className={cn(centered && 'flex flex-col items-center text-center', className)}>
      {titleLine}
    </div>
  );

  if (!back) return block;
  return (
    <div className={cn('flex flex-col gap-3', centered && 'items-center', className)}>
      <LinkButton variant="link" href={back.to} className="w-fit">
        <Icon name="arrowBack" data-icon="inline-start" />
        {back.label ?? 'Zurück'}
      </LinkButton>
      {block}
    </div>
  );
}
