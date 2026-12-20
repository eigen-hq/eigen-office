import {
  IconBell,
  IconCalendarEvent,
  IconNews,
  IconReceipt,
  IconSpeakerphone,
  IconUser,
  IconUsersGroup,
  type TablerIcon,
} from '@tabler/icons-react';
import type { MailThreadSummary } from '@slider/shared';
import { Badge } from '@/components/ui/badge';

/** The labels `mail-labels` gives (the server's `mail-label`), as Post names and shows them. */
export const MAIL_LABELS: Record<string, { name: string; icon: TablerIcon }> = {
  person: { name: 'Persönlich', icon: IconUser },
  newsletter: { name: 'Newsletter', icon: IconNews },
  promotion: { name: 'Werbung', icon: IconSpeakerphone },
  notification: { name: 'Benachrichtigung', icon: IconBell },
  invoice: { name: 'Rechnung', icon: IconReceipt },
  calendar: { name: 'Termin', icon: IconCalendarEvent },
  social: { name: 'Social', icon: IconUsersGroup },
};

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
