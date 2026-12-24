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
 * what each means (the head's „Labels“ and a row's „Label“). `ink`: its icon's colour wherever it
 * stands (the user, 2026-12-24) – the app's accents, as a to-do's status; the name stays plain, to be
 * read on both grounds.
 */
export const MAIL_LABELS: Record<
  string,
  { name: string; icon: PhosphorIcon; ink: string; about: string }
> = {
  person: {
    name: 'Persönlich',
    icon: UserIcon,
    ink: 'text-accent-blue',
    about: 'Ein Mensch hat dir geschrieben – kein Verteiler, kein Dienst.',
  },
  news: {
    name: 'News',
    icon: NewspaperIcon,
    ink: 'text-accent-violet',
    about: 'Newsletter zum Lesen: von Zeitungen, Magazinen und Autoren, Ausgaben voller Artikel.',
  },
  promotion: {
    name: 'Werbung',
    icon: MegaphoneIcon,
    ink: 'text-accent-yellow',
    about: 'Massenpost, die nichts als News ausweist: Angebote, Rabatte, Shop-Newsletter.',
  },
  notification: {
    name: 'Benachrichtigung',
    icon: BellIcon,
    ink: 'text-accent-deleted',
    about: 'Automatische Hinweise von Diensten: Anmeldungen, Bestätigungen, Statusmeldungen.',
  },
  invoice: {
    name: 'Rechnung',
    icon: InvoiceIcon,
    ink: 'text-accent-green',
    about: 'Rechnungen, Quittungen und Zahlungsbelege.',
  },
  calendar: {
    name: 'Termin',
    icon: CalendarDotIcon,
    ink: 'text-accent-red',
    about: 'Einladungen zu Terminen und ihre Änderungen.',
  },
  social: {
    name: 'Social',
    icon: UsersThreeIcon,
    ink: 'text-accent-cyan',
    about: 'Nachrichten aus sozialen Netzwerken wie LinkedIn oder Instagram.',
  },
};
