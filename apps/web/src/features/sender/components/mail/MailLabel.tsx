import type { MailThreadSummary } from '@slider/shared';
import { Badge } from '@/components/ui/badge';
import { MAIL_LABELS } from '../../lib/mail-labels';

/** A conversation's label in its row („Label“) – none where it is not sure. */
export function MailLabel({ thread }: { thread: MailThreadSummary }) {
  const label = thread.label ? MAIL_LABELS[thread.label] : undefined;
  if (!label) return null;
  const Icon = label.icon;
  return (
    <Badge variant="secondary" title={label.name}>
      <Icon data-icon="inline-start" />
      {label.name}
    </Badge>
  );
}
