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

/**
 * The labels `mail-labels` gives (the server's `mail-label`), as Post names and shows them – and
 * what each means, for „Labels“ (`MailLabels`).
 */
export const MAIL_LABELS: Record<string, { name: string; icon: PhosphorIcon; about: string }> = {
  person: {
    name: 'Persönlich',
    icon: UserIcon,
    about: 'Ein Mensch hat dir geschrieben – kein Verteiler, kein Dienst.',
  },
  newsletter: {
    name: 'Newsletter',
    icon: NewspaperIcon,
    about: 'Regelmäßige Post eines Absenders, den du abonniert hast.',
  },
  promotion: {
    name: 'Werbung',
    icon: MegaphoneIcon,
    about: 'Angebote, Rabatte und Aktionen von Shops und Firmen.',
  },
  notification: {
    name: 'Benachrichtigung',
    icon: BellIcon,
    about: 'Automatische Hinweise von Diensten: Anmeldungen, Bestätigungen, Statusmeldungen.',
  },
  invoice: {
    name: 'Rechnung',
    icon: ReceiptIcon,
    about: 'Rechnungen, Quittungen und Zahlungsbelege.',
  },
  calendar: {
    name: 'Termin',
    icon: CalendarDotIcon,
    about: 'Einladungen zu Terminen und ihre Änderungen.',
  },
  social: {
    name: 'Social',
    icon: UsersThreeIcon,
    about: 'Nachrichten aus sozialen Netzwerken wie LinkedIn oder Instagram.',
  },
};
