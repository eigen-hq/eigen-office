import { useMailSignatures } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { t } from '@/lib/i18n';

/** „Keine Signatur“ as the picker's key (ids are never this). */
const NONE = 'keine';

/**
 * Which signature goes under the mail being written (the user, 2026-12-20): the mailbox's own
 * picked at first, another of one's signatures or none for this one mail. `value`: `undefined`
 * the mailbox's, `null` none, else a signature's id. Nothing to pick without signatures.
 */
export function SignatureChoice({
  workspaceId,
  mailboxDefault,
  value,
  onChange,
}: {
  workspaceId: string;
  mailboxDefault: string | null;
  value: string | null | undefined;
  onChange: (value: string | null | undefined) => void;
}) {
  const signatures = useMailSignatures(workspaceId).data ?? [];
  if (signatures.length === 0) return null;
  const picked = value === undefined ? mailboxDefault : value;
  return (
    <Select
      aria-label={t('Signatur')}
      value={picked ?? NONE}
      onChange={(key) => {
        const id = key === NONE ? null : String(key);
        // The mailbox's again: as not picked, it follows the mailbox.
        onChange(id === mailboxDefault ? undefined : id);
      }}
    >
      <SelectTrigger size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {signatures.map((signature) => (
            <SelectItem key={signature.id} id={signature.id}>
              {signature.name}
            </SelectItem>
          ))}
          <SelectItem id={NONE}>{t('Keine Signatur')}</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
