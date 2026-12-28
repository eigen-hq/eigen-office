import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import { useCloudAgent, useMailContacts, usePerson } from '@/lib/api';
import { CLOUD_PROFILE_PARAM, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { useAgentPicture } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { AgentBody } from './AgentBody';
import { PanelPresence } from '@/components/motion';
import { PanelBody, PanelHead, PanelNote } from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import { useChat } from '../hooks/useChat';
import { PersonProfile } from './PersonProfile';
import { ContactProfile } from './ContactProfile';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { InlineButton } from '@/components/ui/link';
import { t } from '@/lib/i18n';

type ProfileKind = 'person' | 'agent' | 'contact';

/** `?profil=` beside the page – one panel at a time: a file's, a to-do's, an event's, a call's make way. */
function withProfile(params: URLSearchParams, profile: string | null) {
  const after = new URLSearchParams(params);
  for (const each of SIDE_PANEL_PARAMS) after.delete(each);
  if (profile) after.set(CLOUD_PROFILE_PARAM, profile);
  return after;
}

/** The profile beside the page, and what opens (the open one's closes again) and closes it. */
function useShownProfile() {
  const [params, setParams] = useSearchParams();
  const value = params.get(CLOUD_PROFILE_PARAM);
  const [kind, id] = value?.split(':') ?? [];
  const shown =
    (kind === 'person' || kind === 'agent' || kind === 'contact') && id ? { kind, id } : null;
  const set = (next: string | null) =>
    setParams((current) => withProfile(current, next), { replace: true });
  return {
    shown,
    toggle: (kind: ProfileKind, id: string) =>
      set(shown?.kind === kind && shown.id === id ? null : `${kind}:${id}`),
    close: () => set(null),
  };
}

/** Opens a profile beside the page (`?profil=kind:id`) – from a menu, wherever one is. */
export function useOpenProfile() {
  const [, setParams] = useSearchParams();
  return (kind: ProfileKind, id: string) =>
    setParams((current) => withProfile(current, `${kind}:${id}`), { replace: true });
}

/**
 * A chat's picture in its head (a person, an agent, oneself) as a button: a click slides their
 * profile in beside the page, as a to-do's (the user, 2026-12-16).
 */
export function ProfileButton({
  kind,
  id,
  name,
  className,
  children,
}: {
  kind: ProfileKind;
  id: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  const { shown, toggle } = useShownProfile();
  return (
    // React Aria's button without shadcn's box: the picture is what one presses.
    <InlineButton
      aria-label={t('Profil von {{name}}', { name })}
      aria-pressed={shown?.kind === kind && shown.id === id}
      onPress={() => toggle(kind, id)}
      className={cn('flex shrink-0 hover:opacity-80', className)}
    >
      {children}
    </InlineButton>
  );
}

/** Nobody there (any more), or not told: the panel says why. */
function Nobody({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <>
      <PanelHead
        closeLabel={t('Profil schließen (Esc)')}
        title={t('Nicht gefunden')}
        onClose={onClose}
      />
      <PanelBody>
        <PanelNote>{message}</PanelNote>
      </PanelBody>
    </>
  );
}

/** A person (`PersonProfile`), once it is known who. */
function PersonBody({
  userId,
  person,
  onClose,
}: {
  userId: string;
  person: ReturnType<typeof usePerson>;
  onClose: () => void;
}) {
  const ui = useChat();
  const author: AccountAuthor | null =
    userId === ui.me.id
      ? ui.me
      : person.data
        ? { type: 'owner', id: userId, name: person.data.name, color: person.data.color }
        : null;
  if (author) return <PersonProfile person={author} query={person} onClose={onClose} />;
  if (person.isError) return <Nobody message={person.error.message} onClose={onClose} />;
  return null;
}

/** One's own contact (someone outside): its fields, typed into where they stand. */
function ContactBody({
  contactId,
  contacts,
  onClose,
}: {
  contactId: string;
  contacts: ReturnType<typeof useMailContacts>;
  onClose: () => void;
}) {
  const contact = contacts.data?.find((each) => each.id === contactId);
  if (contact) return <ContactProfile contact={contact} onClose={onClose} />;
  if (contacts.data || contacts.isError)
    return (
      <Nobody
        message={contacts.error?.message ?? t('Diesen Kontakt gibt es nicht (mehr).')}
        onClose={onClose}
      />
    );
  return null;
}

/**
 * A person's or an agent's profile in the side panel beside the page (`?profil=`), opened from
 * their picture in a chat's head. Esc or the ✕ closes it.
 */
export function ProfilePanel() {
  const ui = useChat();
  const { shown, close } = useShownProfile();
  // Here, not in the profile: cutting it takes the profile's place.
  const picture = useAgentPicture(ui.workspace.id, ui.notify);
  useEscapeToClose(!!shown, close);
  // It slides in once what it shows is there, as a file's. Asked here alone: one that failed is
  // asked again by whatever else reads it as it comes, and the panel went and came without end.
  const idOf = (kind: ProfileKind) => (shown?.kind === kind ? shown.id : null);
  const person = usePerson(ui.workspace.id, idOf('person'));
  const agent = useCloudAgent(ui.workspace.id, idOf('agent'));
  const contacts = useMailContacts(idOf('contact') ? ui.workspace.id : '');
  const asked = shown?.kind === 'agent' ? agent : shown?.kind === 'contact' ? contacts : person;
  // Failed once it stays, saying why, while it is asked for again (an agent's every few seconds).
  const loading = !!shown && asked.isPending && asked.errorUpdateCount === 0;
  return (
    <>
      <PanelPresence loading={loading}>
        {shown && !loading && (
          <SidePanel aria-label={t('Profil')} onClose={close}>
            {shown.kind === 'agent' ? (
              <AgentBody
                key={shown.id}
                agentId={shown.id}
                found={agent}
                picture={picture}
                onClose={close}
              />
            ) : shown.kind === 'contact' ? (
              <ContactBody
                key={shown.id}
                contactId={shown.id}
                contacts={contacts}
                onClose={close}
              />
            ) : (
              <PersonBody key={shown.id} userId={shown.id} person={person} onClose={close} />
            )}
          </SidePanel>
        )}
      </PanelPresence>
      {picture.parts}
    </>
  );
}
