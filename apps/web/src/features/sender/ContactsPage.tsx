import { useState } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type AccountAuthor } from '@slider/shared';
import { Empty } from '@/features/cloud';
import { ROLE_LABELS, ViewSearch } from '@/features/workspaces';
import { useMembers, useOpenSenderDirect } from '@/lib/api';
import { pluralize } from '@/lib/format';
import { Badge, IconButton } from '@/ui';
import { chatViewPath } from './components/ChatTitle';
import { MenuButton } from './components/MenuButton';
import { PersonFace } from './components/PersonFace';
import { useSender } from './hooks/useSender';
import { PAGE_HEADER, PAGE_TITLE } from './lib/title';

const longDay = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * Sender's „Kontakte“ (a place of the side bar, off until turned on under „Anpassen“): everyone
 * of the workspace by name, with their role and since when they are in it. A click opens the chat
 * with them on their „Profil“ – areas, mail, phone, birthday; the bubble opens the chat itself.
 * A name typed beside the title narrows them.
 */
export function Component() {
  const ui = useSender();
  const navigate = useNavigate();
  const openDirect = useOpenSenderDirect(ui.workspace.id);
  const members = useMembers(ui.workspace.id).data;
  const [query, setQuery] = useState('');
  const wanted = searchFold(query.trim());
  const people = (ui.home?.people ?? [])
    .filter((person) => person.id !== ui.me.id)
    .filter((person) => !wanted || searchFold(person.name).includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const memberOf = (id: string) => members?.find((each) => each.userId === id);

  const open = (person: AccountAuthor, view: 'chat' | 'profile') => {
    const go = (path: string) => void navigate(chatViewPath(path, view));
    const known = ui.home?.direct.find((each) => each.person?.id === person.id);
    if (known) return go(ui.pathOf(known));
    if (openDirect.isPending) return;
    openDirect.mutate(person.id, {
      onSuccess: (channel) => go(ui.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };

  return (
    <section aria-label="Kontakte" className="flex min-h-0 flex-1 flex-col gap-3">
      <header className={`${PAGE_HEADER} max-sm:flex-wrap`}>
        <MenuButton />
        <h1 className={`${PAGE_TITLE} min-w-0 flex-1`}>Kontakte</h1>
        {query.trim() !== '' && (
          <span className="shrink-0 text-xs text-fg-muted" role="status">
            {people.length === 0
              ? 'Niemand gefunden'
              : pluralize(people.length, 'Person', 'Personen')}
          </span>
        )}
        <ViewSearch
          label="Person suchen"
          value={query}
          onChange={setQuery}
          className="w-64 max-sm:order-last max-sm:w-full"
        />
      </header>
      {!ui.home ? (
        <div className="flex-1" />
      ) : people.length === 0 ? (
        <Empty
          icon="person"
          title={wanted ? 'Niemand gefunden' : 'Noch niemand hier'}
          message={
            wanted
              ? `Niemand heißt wie „${query.trim()}“.`
              : 'Wer in den Workspace kommt, steht hier – mit Profil und Chat.'
          }
        />
      ) : (
        <ul
          aria-label="Kontakte"
          className="-mx-2 flex min-h-0 flex-1 flex-col overflow-y-auto py-1"
        >
          {people.map((person) => {
            const member = memberOf(person.id);
            return (
              <li
                key={person.id}
                className="group flex items-center gap-1 rounded-control pr-2 hover:bg-surface-1"
              >
                <button
                  type="button"
                  onClick={() => open(person, 'profile')}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-2 text-left focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                >
                  <PersonFace person={person} size={32} workspaceId={ui.workspace.id} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-body font-medium text-fg">{person.name}</span>
                    {member && (
                      <span className="truncate text-xs text-fg-muted">
                        Seit {longDay.format(new Date(member.joinedAt))}
                      </span>
                    )}
                  </span>
                  {member && <Badge className="ml-auto">{ROLE_LABELS[member.role]}</Badge>}
                </button>
                <IconButton
                  icon="chatBubble"
                  label={`Chat mit ${person.name}`}
                  size="sm"
                  variant="subtle"
                  onClick={() => open(person, 'chat')}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
