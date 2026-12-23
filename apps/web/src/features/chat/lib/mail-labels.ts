import {
  BellIcon,
  CalendarDotIcon,
  MegaphoneIcon,
  NewspaperIcon,
  InvoiceIcon,
  UserIcon,
  UsersThreeIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/**
 * The labels `mail-labels` gives (the server's `mail-label`), as Post names and shows them – and
 * what each means (the head's „Labels“ and a row's „Label“).
 */
export const MAIL_LABELS: Record<string, { name: string; icon: PhosphorIcon; about: string }> = {
  person: {
    name: 'Persönlich',
    icon: UserIcon,
    about: 'Ein Mensch hat dir geschrieben – kein Verteiler, kein Dienst.',
  },
  news: {
    name: 'News',
    icon: NewspaperIcon,
    about: 'Newsletter zum Lesen: von Zeitungen, Magazinen und Autoren, Ausgaben voller Artikel.',
  },
  promotion: {
    name: 'Werbung',
    icon: MegaphoneIcon,
    about: 'Massenpost, die nichts als News ausweist: Angebote, Rabatte, Shop-Newsletter.',
  },
  notification: {
    name: 'Benachrichtigung',
    icon: BellIcon,
    about: 'Automatische Hinweise von Diensten: Anmeldungen, Bestätigungen, Statusmeldungen.',
  },
  invoice: {
    name: 'Rechnung',
    icon: InvoiceIcon,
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
