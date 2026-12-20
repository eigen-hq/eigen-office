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
