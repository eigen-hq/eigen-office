import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import { useCloudAgent, useMailContacts, usePerson } from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import {
  CLOUD_CALL_PARAM,
  CLOUD_EVENT_PARAM,
  CLOUD_FILE_PARAM,
  CLOUD_PROFILE_PARAM,
  CLOUD_TODO_PARAM,
} from '@/lib/routes';
import { AgentAuto, AgentAvatar, AgentDesk, AgentWays } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { PanelPresence } from '@/components/motion';
import { SidePanel } from '@/components/side-panel';
import { useSender } from '../hooks/useSender';
import { PersonProfile } from './PersonProfile';
import { ContactProfile } from './ContactProfile';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import { XIcon } from '@phosphor-icons/react';

type ProfileKind = 'person' | 'agent' | 'contact';

/** `?profil=` beside the page – one panel at a time: a file's, a to-do's, an event's, a call's make way. */
function withProfile(search: string, profile: string | null): string {
  const after = new URLSearchParams(search);
  if (profile) after.set(CLOUD_PROFILE_PARAM, profile);
  else after.delete(CLOUD_PROFILE_PARAM);
  after.delete(CLOUD_FILE_PARAM);
  after.delete(CLOUD_TODO_PARAM);
  after.delete(CLOUD_EVENT_PARAM);
  after.delete(CLOUD_CALL_PARAM);
  return after.size ? `?${after}` : '';
}

/** The profile beside the page, and what opens (the open one's closes again) and closes it. */
function useShownProfile() {
  const [params, setParams] = useSearchParams();
  const value = params.get(CLOUD_PROFILE_PARAM);
  const [kind, id] = value?.split(':') ?? [];
  const shown =
    (kind === 'person' || kind === 'agent' || kind === 'contact') && id
      ? { kind: kind as ProfileKind, id }
      : null;
  const set = (next: string | null) =>
    setParams((current) => new URLSearchParams(withProfile(`?${current}`, next)), {
      replace: true,
    });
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
    setParams((current) => new URLSearchParams(withProfile(`?${current}`, `${kind}:${id}`)), {
      replace: true,
    });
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
      aria-label={`Profil von ${name}`}
      aria-pressed={shown?.kind === kind && shown.id === id}
      onPress={() => toggle(kind, id)}
      className={cn('flex shrink-0 hover:opacity-80', className)}
    >
      {children}
    </InlineButton>
  );
}

/** The panel's head: whose profile, and ✕ – padded as shadcn's sheet header (`p-4`). */
function Head({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <header className="page-head flex shrink-0 items-center gap-2 border-b border-border p-4">
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{name}</h2>
      <Button
        aria-label="Profil schließen (Esc)"
        size="icon"
        onPress={onClose}
        variant="ghost"
        title="Profil schließen (Esc)"
      >
        <XIcon />
      </Button>
    </header>
  );
}

/** Under the head, scrolling: the picture (shadcn's avatar), the details under it. */
const BODY = 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4';

/** A person: their picture, role, since when, areas and how to reach them (`PersonProfile`). */
function PersonBody({ userId, onClose }: { userId: string; onClose: () => void }) {
  const ui = useSender();
  const person = usePerson(ui.workspace.id, userId);
  const author: AccountAuthor | null =
    userId === ui.me.id
      ? ui.me
      : person.data
        ? { type: 'owner', id: userId, name: person.data.name, color: person.data.color }
        : null;
  return (
    <>
      <Head name={author?.name ?? ''} onClose={onClose} />
      <div className={BODY}>
        {author ? (
          <PersonProfile person={author} />
        ) : person.isError ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Nicht gefunden
              </EmptyTitle>
              <EmptyDescription>{person.error.message}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </div>
    </>
  );
}

/** One's own contact (someone outside): its fields, typed into where they stand. */
function ContactBody({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const ui = useSender();
  const contacts = useMailContacts(ui.workspace.id);
  const contact = contacts.data?.find((each) => each.id === contactId);
  return (
    <>
      <Head name={contact ? contact.name || contact.address : ''} onClose={onClose} />
      <div className={BODY}>
        {contact ? (
          <ContactProfile contact={contact} onGone={onClose} />
        ) : contacts.data || contacts.isError ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Kontakt nicht gefunden
              </EmptyTitle>
              <EmptyDescription>
                {contacts.error?.message ?? 'Diesen Kontakt gibt es nicht mehr.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </div>
    </>
  );
}

/** An agent: its picture, then how it works on its own, how it works and its desk. */
function AgentBody({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const ui = useSender();
  const found = useCloudAgent(ui.workspace.id, agentId);
  const agent = found.data;
  return (
    <>
      <Head name={agent?.title ?? ''} onClose={onClose} />
      <div className={BODY}>
        {agent ? (
          <>
            <AgentAvatar id={agent.id} size="default" />
            <AgentAuto agent={agent} />
            <AgentWays agent={agent} />
            <AgentDesk agent={agent} workspaceId={ui.workspace.id} notify={ui.notify} />
          </>
        ) : found.isError ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Agent nicht gefunden
              </EmptyTitle>
              <EmptyDescription>{found.error.message}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </div>
    </>
  );
}

/**
 * A person's or an agent's profile in the side panel beside the page (`?profil=`), opened from
 * their picture in a chat's head: the picture, the details under it – where the column
 * beside the chat had them. Esc or ✕ closes it.
 */
export function ProfilePanel() {
  const { shown, close } = useShownProfile();
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!shown || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (!shown) return <PanelPresence />;
  return (
    <PanelPresence>
      <SidePanel aria-label="Profil">
        {shown.kind === 'agent' ? (
          <AgentBody key={shown.id} agentId={shown.id} onClose={close} />
        ) : shown.kind === 'contact' ? (
          <ContactBody key={shown.id} contactId={shown.id} onClose={close} />
        ) : (
          <PersonBody key={shown.id} userId={shown.id} onClose={close} />
        )}
      </SidePanel>
    </PanelPresence>
  );
}
