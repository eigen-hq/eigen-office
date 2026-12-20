import { useState } from 'react';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import type { MailContact } from '@slider/shared';
import { useDeleteMailContact, useUpdateMailContact } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { useSender } from '../hooks/useSender';
import { useWriteMailTo } from '../hooks/useWriteMailTo';
import { mailAuthor } from '../lib/mail';

type Field = 'name' | 'address' | 'company' | 'phone' | 'note';

const FIELDS: { key: Field; label: string; type?: string; autoComplete?: string }[] = [
  { key: 'name', label: 'Name', autoComplete: 'name' },
  { key: 'address', label: 'E-Mail-Adresse', type: 'email', autoComplete: 'email' },
  { key: 'company', label: 'Firma', autoComplete: 'organization' },
  { key: 'phone', label: 'Telefon', type: 'tel', autoComplete: 'tel' },
];

/**
 * One's own contact beside the page (`?profil=contact:…`): its picture, „Mail schreiben“, and its
 * fields typed into where they stand – each kept as it is left (no „Speichern“, no toast). „Kontakt
 * löschen“ asks first.
 */
export function ContactProfile({
  contact,
  onGone,
}: {
  contact: MailContact;
  /** Deleted: the panel closes. */
  onGone: () => void;
}) {
  const ui = useSender();
  const update = useUpdateMailContact(ui.workspace.id);
  const remove = useDeleteMailContact(ui.workspace.id);
  const writeMailTo = useWriteMailTo();
  const [draft, setDraft] = useState<Record<Field, string>>(contact);
  const [asking, setAsking] = useState(false);
  const keep = (key: Field) => {
    const value = draft[key].trim();
    if (value === contact[key]) return;
    if (key === 'address' && !value) return setDraft({ ...draft, address: contact.address });
    update.mutate(
      { id: contact.id, [key]: value },
      {
        onError: (error) => {
          ui.notify(error.message, 'danger');
          setDraft((now) => ({ ...now, [key]: contact[key] }));
        },
      },
    );
  };
  const field = (key: Field) => ({
    value: draft[key],
    onChange: (text: string) => setDraft((now) => ({ ...now, [key]: text })),
    onBlur: () => keep(key),
  });
  return (
    <section
      aria-label={`Kontakt ${contact.name || contact.address}`}
      className="flex flex-col gap-6"
    >
      <div className="flex items-center gap-3">
        <UserAvatar author={mailAuthor(contact, [])} size="default" nativeTitle={false} />
        <Button
          variant="outline"
          className="ml-auto"
          onPress={() => {
            if (!writeMailTo(contact.address)) window.location.href = `mailto:${contact.address}`;
          }}
        >
          <PencilSimpleIcon data-icon="inline-start" />
          Mail schreiben
        </Button>
      </div>
      {FIELDS.map((one) => (
        <TextField key={one.key} {...field(one.key)}>
          <Label>{one.label}</Label>
          <Input type={one.type} autoComplete={one.autoComplete} />
        </TextField>
      ))}
      <TextField {...field('note')}>
        <Label>Notiz</Label>
        <Textarea />
      </TextField>
      <Button variant="ghost" className="self-start" onPress={() => setAsking(true)}>
        <TrashIcon data-icon="inline-start" />
        Kontakt löschen
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`„${contact.name || contact.address}“ löschen?`}
        description="Der Kontakt geht, seine Mails bleiben."
        confirmLabel="Löschen"
        confirmIcon={TrashIcon}
        onConfirm={() => {
          setAsking(false);
          onGone();
          remove.mutate(contact.id, { onError: (error) => ui.notify(error.message, 'danger') });
        }}
      />
    </section>
  );
}
