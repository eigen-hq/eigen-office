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
import { t } from '@/lib/i18n';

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
    name: t('Persönlich'),
    icon: UserIcon,
    ink: 'text-accent-blue',
    about: t('Ein Mensch hat dir geschrieben – kein Verteiler, kein Dienst.'),
  },
  news: {
    name: t('News'),
    icon: NewspaperIcon,
    ink: 'text-accent-violet',
    about: t(
      'Newsletter zum Lesen: von Zeitungen, Magazinen und Autoren, Ausgaben voller Artikel.',
    ),
  },
  promotion: {
    name: t('Werbung'),
    icon: MegaphoneIcon,
    ink: 'text-accent-yellow',
    about: t('Massenpost, die nichts als News ausweist: Angebote, Rabatte, Shop-Newsletter.'),
  },
  notification: {
    name: t('Benachrichtigung'),
    icon: BellIcon,
    ink: 'text-accent-deleted',
    about: t('Automatische Hinweise von Diensten: Anmeldungen, Bestätigungen, Statusmeldungen.'),
  },
  invoice: {
    name: t('Rechnung'),
    icon: InvoiceIcon,
    ink: 'text-accent-green',
    about: t('Rechnungen, Quittungen und Zahlungsbelege.'),
  },
  calendar: {
    name: t('Termin'),
    icon: CalendarDotIcon,
    ink: 'text-accent-red',
    about: t('Einladungen zu Terminen und ihre Änderungen.'),
  },
  social: {
    name: t('Social'),
    icon: UsersThreeIcon,
    ink: 'text-accent-cyan',
    about: t('Nachrichten aus sozialen Netzwerken wie LinkedIn oder Instagram.'),
  },
};
