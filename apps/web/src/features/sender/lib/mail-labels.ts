import {
  BellIcon,
  CalendarDotIcon,
  MegaphoneIcon,
  NewspaperIcon,
  ReceiptIcon,
  UserIcon,
  UsersThreeIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/** The labels `mail-labels` gives (the server's `mail-label`), as Post names and shows them. */
export const MAIL_LABELS: Record<string, { name: string; icon: PhosphorIcon }> = {
  person: { name: 'Persönlich', icon: UserIcon },
  newsletter: { name: 'Newsletter', icon: NewspaperIcon },
  promotion: { name: 'Werbung', icon: MegaphoneIcon },
  notification: { name: 'Benachrichtigung', icon: BellIcon },
  invoice: { name: 'Rechnung', icon: ReceiptIcon },
  calendar: { name: 'Termin', icon: CalendarDotIcon },
  social: { name: 'Social', icon: UsersThreeIcon },
};
