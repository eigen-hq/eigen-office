import { useId, useState, type KeyboardEvent } from 'react';
import { EnvelopeSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import type { MailContact } from '@slider/shared';
import { useDeleteMailContact, useUpdateMailContact } from '@/lib/api';
import { closeOnFieldEscape } from '@/lib/dom';
import {
  PanelBody,
  PanelFact,
  PanelFoot,
  PanelHead,
  PanelSection,
  PanelTitleInput,
  PanelTool,
} from '@/components/panel';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { useChat } from '../hooks/useChat';
import { useWriteMailTo } from '../hooks/useWriteMailTo';
import { mailAuthor } from '../lib/mail';
import { t } from '@/lib/i18n';

type Field = 'name' | 'address' | 'company' | 'phone' | 'note';

const FIELDS: {
  key: Field;
  label: string;
  inputMode?: 'email' | 'tel';
  autoComplete: string;
  placeholder: string;
}[] = [
  {
    key: 'address',
    label: t('E-Mail'),
    inputMode: 'email',
    autoComplete: 'email',
    placeholder: t('E-Mail hinzufügen'),
  },
  {
    key: 'company',
    label: t('Firma'),
    autoComplete: 'organization',
    placeholder: t('Firma hinzufügen'),
  },
  {
    key: 'phone',
    label: t('Telefon'),
    inputMode: 'tel',
    autoComplete: 'tel',
    placeholder: t('Telefon hinzufügen'),
  },
];

/** Enter in a field of one line: kept, as left. */
const leaveOnEnter = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.blur();
};

/**
 * One's own contact beside the page (`?profil=contact:…`): its fields typed into where they stand,
 * the name in the head – each kept as it is left (no „Speichern“, no toast). At the foot „Mail
 * schreiben“ and „Löschen“, which asks first.
 */
export function ContactProfile({
  contact,
  onClose,
}: {
  contact: MailContact;
  onClose: () => void;
}) {
  const ui = useChat();
  const id = useId();
  const update = useUpdateMailContact(ui.workspace.id);
  const remove = useDeleteMailContact(ui.workspace.id);
  const writeMailTo = useWriteMailTo();
  const [draft, setDraft] = useState<Record<Field, string>>(contact);
  const [asking, setAsking] = useState(false);
  const name = contact.name || contact.address;
  const keep = (key: Field) => {
    const value = draft[key].trim();
    if (value === contact[key]) return;
    if (key === 'address' && !value) return setDraft({ ...draft, address: contact.address });
    // Not `mutate`'s own callback: Esc keeps a field and closes the panel, which would drop it.
    update.mutateAsync({ id: contact.id, [key]: value }).catch((error: Error) => {
      ui.notify(error.message, 'danger');
      setDraft((now) => ({ ...now, [key]: contact[key] }));
    });
  };
  const field = (key: Field) => ({
    value: draft[key],
    onChange: ({ target }: { target: { value: string } }) => {
      // Pasted lines: only the note has any.
      const text = key === 'note' ? target.value : target.value.replace(/\s*\n\s*/g, ' ');
      setDraft((now) => ({ ...now, [key]: text }));
    },
    onBlur: () => keep(key),
  });
  return (
    <section
      aria-label={t('Kontakt {{name}}', { name })}
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => closeOnFieldEscape(event, onClose)}
    >
      <PanelHead
        title={name}
        mark={<UserAvatar author={mailAuthor(contact, [])} size="sm" />}
        typed={
          <PanelTitleInput
            {...field('name')}
            aria-label={t('Name')}
            autoComplete="name"
            placeholder={contact.address}
            onKeyDown={leaveOnEnter}
          />
        }
        closeLabel={t('Kontakt schließen (Esc)')}
        onClose={onClose}
      />
      <PanelBody>
        {FIELDS.map((one) => (
          <PanelFact key={one.key} label={one.label} htmlFor={`${id}-${one.key}`} control>
            {/* A line that takes a second where it is long: a phone cuts an address else. */}
            <Textarea
              id={`${id}-${one.key}`}
              rows={1}
              inputMode={one.inputMode}
              autoComplete={one.autoComplete}
              placeholder={one.placeholder}
              onKeyDown={leaveOnEnter}
              {...field(one.key)}
            />
          </PanelFact>
        ))}
        <PanelSection title={t('Notiz')}>
          <Textarea
            {...field('note')}
            rows={1}
            aria-label={t('Notiz')}
            placeholder={t('Notiz hinzufügen …')}
          />
        </PanelSection>
      </PanelBody>
      <PanelFoot>
        <PanelTool
          label={t('Mail schreiben')}
          onPress={() => {
            if (!writeMailTo(contact.address)) window.location.href = `mailto:${contact.address}`;
          }}
        >
          <EnvelopeSimpleIcon />
        </PanelTool>
        <PanelTool label={t('Löschen')} apart onPress={() => setAsking(true)}>
          <TrashIcon />
        </PanelTool>
      </PanelFoot>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('„{{name}}“ löschen?', { name })}
        description={t('Der Kontakt geht, seine Mails bleiben.')}
        confirmLabel={t('Löschen')}
        confirmIcon={TrashIcon}
        onConfirm={() => {
          setAsking(false);
          onClose();
          remove
            .mutateAsync(contact.id)
            .catch((error: Error) => ui.notify(error.message, 'danger'));
        }}
      />
    </section>
  );
}
