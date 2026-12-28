import { useCellMailboxMissing } from '@/lib/api';
import { t } from '@/lib/i18n';

/**
 * What „Noch kein Postfach“ says: where the cell keeps people's mailboxes and one has none there,
 * that an admin makes it first – it comes by itself then; otherwise `message`.
 */
export function useNoMailboxMessage(message: string) {
  const missing = useCellMailboxMissing().data ?? false;
  return missing
    ? t(
        'Ein Postfach der Firma hast du noch nicht – ein Admin legt es in der Console an, dann ist es hier von selbst. Bis dahin kannst du ein anderes eintragen.',
      )
    : message;
}
