import type { MailThreadSummary } from '@slider/shared';
import { Badge } from '@/components/ui/badge';
import { MAIL_LABELS } from '../../lib/mail-labels';

/** A conversation's label in its row („Label“) – none where it is not sure; or one by its key. */
export function MailLabel({ thread, label: key }: { thread?: MailThreadSummary; label?: string }) {
  const name = key ?? thread?.label;
  const label = name ? MAIL_LABELS[name] : undefined;
  if (!label) return null;
  const Icon = label.icon;
  return (
    // Narrow column: the name ends in „…“ down to the icon alone, the pill stays a pill (the user).
    <Badge variant="secondary" title={label.name} className="min-w-0 max-w-full shrink">
      <Icon data-icon="inline-start" className="shrink-0" />
      <span className="min-w-0 truncate">{label.name}</span>
    </Badge>
  );
}
