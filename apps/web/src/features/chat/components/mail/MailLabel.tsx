import { useEffect, useRef, useState } from 'react';
import type { MailThreadSummary } from '@slider/shared';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { MAIL_LABELS } from '../../lib/mail-labels';

/**
 * A conversation's label in its row („Label“) – none where it is not sure; or one by its key.
 * `plain`: its icon and name, no pill – at the end of a row's second line, as quiet as the date.
 */
export function MailLabel({
  thread,
  label: key,
  plain = false,
}: {
  thread?: MailThreadSummary;
  label?: string;
  plain?: boolean;
}) {
  const name = key ?? thread?.label;
  const label = name ? MAIL_LABELS[name] : undefined;
  const text = useRef<HTMLSpanElement>(null);
  // Its name cut („…“ or the icon alone): then its name on hover and focus (the user).
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const shown = text.current;
    if (!shown || typeof ResizeObserver === 'undefined') return;
    const measure = () =>
      setCut(shown.offsetParent === null || shown.scrollWidth > shown.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(shown.parentElement ?? shown);
    measure();
    return () => observer.disconnect();
  }, [label]);
  if (!label) return null;
  const Icon = label.icon;
  if (plain)
    return (
      <TooltipTrigger isDisabled={!cut}>
        {/* Ends under the row's tick: a small icon button's edge, 6px. */}
        <span
          role="img"
          aria-label={label.name}
          className="flex items-center gap-1.5 pr-1.5 text-xs"
        >
          <Icon className={cn('size-4', label.ink)} />
          {/* Beside an open mail its icon alone: the subject needs the room. */}
          <span ref={text} className="@max-2xs:hidden">
            {label.name}
          </span>
        </span>
        <Tooltip>{label.name}</Tooltip>
      </TooltipTrigger>
    );
  return (
    // shadcn's tooltip, as the files' (`MailFiles`).
    <TooltipTrigger isDisabled={!cut}>
      {/* Narrow column: the name ends in „…“; with room for less than 3 letters (4rem: the pill's
          edges and icon, 3 letters and „…“) only the icon (the user). */}
      <Badge
        variant="secondary"
        role="img"
        aria-label={label.name}
        className="min-w-0 max-w-full shrink"
      >
        <Icon data-icon="inline-start" className={cn('shrink-0', label.ink)} />
        <span ref={text} className="min-w-0 truncate @max-[4rem]/label:hidden">
          {label.name}
        </span>
      </Badge>
      <Tooltip>{label.name}</Tooltip>
    </TooltipTrigger>
  );
}
