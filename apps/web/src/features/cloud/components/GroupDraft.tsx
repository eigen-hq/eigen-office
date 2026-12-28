import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Input } from 'react-aria-components';
import { MAX_CHAT_NAME, searchFold, type AccountAuthor, type ChatChannel } from '@slider/shared';
import { DEFAULT_COVER, GroupMark, PersonFace, useChatOrNull } from '@/features/chat';
import { MovingGridListItem, useCameIn } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { PushRow } from '@/components/ui/swipe-row';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useCreateChatGroup, useOpenChatDirect } from '@/lib/api';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { PlusIcon, UsersIcon, XIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';
import { NoHits } from './ColumnFrame';
import { CloudPage } from './CloudPage';
import { ColumnSearch } from './ColumnSearch';
import { Empty } from './Empty';
import { t } from '@/lib/i18n';

/*
 * „Neue Gruppe“ (the user, 2026-12-21): the workspace's people, found by a
 * search – the list stays as it is, whoever is picked (the user, 2026-12-26) – and the new group's
 * page: its sign, its name typed where a chat's name stands. „Erstellen“ (or Enter in the name)
 * makes it; one person alone opens the chat with them. Wide, the list stands in „Team“'s column with
 * „Erstellen“ at its foot and the page beside it lists those picked; Esc, or going elsewhere, and
 * it is gone. Narrow, the list is a page of its own (`NewGroupPage`).
 */

export interface GroupDraft {
  picked: string[];
  setPicked: Dispatch<SetStateAction<string[]>>;
  query: string;
  setQuery: (query: string) => void;
  name: string;
  setName: (name: string) => void;
  /** Somebody is picked, and it is not being made already. */
  ready: boolean;
  save: () => void;
  end: () => void;
}

/** What is picked and typed for a new group. `onEnd`: it is made or left, `to` its chat. */
export function useNewGroup(onEnd: (to: string | null) => void) {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const create = useCreateChatGroup(ui.workspace.id);
  const open = useOpenChatDirect(ui.workspace.id);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const clear = () => {
    setPicked([]);
    setQuery('');
    setName('');
  };
  const ready = !!chatUi && picked.length > 0 && !create.isPending && !open.isPending;
  const save = () => {
    const [first, ...more] = picked;
    if (!chatUi || !first || !ready) return;
    const show = (channel: ChatChannel) => {
      clear();
      onEnd(chatUi.pathOf(channel));
    };
    const failed = (error: Error) => ui.notify(error.message, 'danger');
    if (more.length > 0) {
      create.mutate({ name, userIds: picked }, { onSuccess: show, onError: failed });
      return;
    }
    // One person alone: the chat with them – already there, straight to it.
    const known = chatUi.home?.direct.find((each) => each.person?.id === first);
    if (known) show(known);
    else open.mutate(first, { onSuccess: show, onError: failed });
  };
  const end = () => {
    clear();
    onEnd(null);
  };
  const draft: GroupDraft = {
    picked,
    setPicked,
    query,
    setQuery,
    name,
    setName,
    ready,
    save,
    end,
  };
  return { draft, clear };
}

const GroupDraftContext = createContext<{
  draft: GroupDraft | null;
  start: () => void;
} | null>(null);

export function GroupDraftProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { draft, clear } = useNewGroup((to) => {
    setOpen(false);
    if (to) void navigate(to);
  });
  // Another page opened: the draft goes.
  const { pathname } = useLocation();
  const [openedAt, setOpenedAt] = useState(pathname);
  if (openedAt !== pathname) {
    setOpenedAt(pathname);
    setOpen(false);
  }
  return (
    <GroupDraftContext.Provider
      value={{
        draft: open ? draft : null,
        start: () => {
          clear();
          setOpen(true);
        },
      }}
    >
      {children}
    </GroupDraftContext.Provider>
  );
}

export function useGroupDraft() {
  return useContext(GroupDraftContext) ?? { draft: null, start: () => {} };
}

/** The workspace's people to pick from – oneself is in every group one makes. */
function usePeople(): AccountAuthor[] {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  return (chatUi?.home?.people ?? [])
    .filter((person) => person.id !== ui.userId)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** A person's sign and name in a row. */
function PersonWords({ person }: { person: AccountAuthor }) {
  const ui = useCloud();
  return (
    <>
      <span className={rowMarkClass}>
        <PersonFace person={person} size="sm" workspaceId={ui.workspace.id} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
    </>
  );
}

/** Picks a person, at the end of those picked, or takes them out. */
const withPerson = (id: string) => (picked: string[]) =>
  picked.includes(id) ? picked : [...picked, id];
const withoutPerson = (id: string) => (picked: string[]) => picked.filter((each) => each !== id);

/**
 * What is in a person's row, pushed over by a finger (the user, 2026-12-26): to the right picks them,
 * to the left takes them out, as the tabs „Team“ and „Ausgewählt“ stand. `leaves`: they go from this
 * list by it.
 */
function PersonPush({
  draft: { picked, setPicked },
  person: { id },
  leaves,
  children,
}: {
  draft: GroupDraft;
  person: AccountAuthor;
  leaves: boolean;
  children: ReactNode;
}) {
  const touch = useMediaQuery('(pointer: coarse)');
  if (!touch) return children;
  const isPicked = picked.includes(id);
  return (
    <PushRow
      onRight={isPicked ? undefined : () => setPicked(withPerson(id))}
      onLeft={isPicked ? () => setPicked(withoutPerson(id)) : undefined}
      leaves={leaves}
      className="gap-3"
    >
      {children}
    </PushRow>
  );
}

/** At a row's end: takes the person in, or out again. */
function PersonButton({ draft, person }: { draft: GroupDraft; person: AccountAuthor }) {
  const isPicked = draft.picked.includes(person.id);
  const word = isPicked
    ? t('{{name}} entfernen', { name: person.name })
    : t('{{name}} hinzufügen', { name: person.name });
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={word}
      title={isPicked ? t('Entfernen') : t('Hinzufügen')}
      {...itemControlProps}
      onPress={() => draft.setPicked(isPicked ? withoutPerson(person.id) : withPerson(person.id))}
    >
      {isPicked ? <XIcon /> : <PlusIcon />}
    </Button>
  );
}

/**
 * The people to pick in the column, those the search leaves: a press picks one, or takes them out.
 * Those picked stay, lit as an open chat's row (the user, 2026-12-26: no checkboxes).
 */
export function GroupPeople({ draft, className }: { draft: GroupDraft; className?: string }) {
  const people = usePeople();
  const fold = searchFold(draft.query.trim());
  const shown = people.filter((person) => !fold || searchFold(person.name).includes(fold));
  return (
    <GridList
      aria-label={t('Personen der neuen Gruppe')}
      selectionMode="multiple"
      selectedKeys={draft.picked}
      onSelectionChange={(keys) => {
        const now =
          keys === 'all'
            ? [...draft.picked, ...shown.map((person) => person.id)]
            : [...keys].map(String);
        // In the order picked, the last one at the end.
        const kept = draft.picked.filter((id) => now.includes(id));
        draft.setPicked([...new Set([...kept, ...now])]);
      }}
      renderEmptyState={() => (fold ? <NoHits /> : null)}
      className={cn('w-full', pageRowsClass, className)}
    >
      {shown.map((person) => (
        <GridListItem
          key={person.id}
          id={person.id}
          textValue={person.name}
          className={cn(
            pageRowClass,
            'flex cursor-pointer gap-3',
            draft.picked.includes(person.id) && openRowClass,
          )}
        >
          <PersonPush draft={draft} person={person} leaves={false}>
            <PersonWords person={person} />
          </PersonPush>
        </GridListItem>
      ))}
    </GridList>
  );
}

/**
 * The people not picked yet, on the narrow page (the user, 2026-12-26: no checkboxes there): their button
 * or a push picks one, who goes from here to „Ausgewählt“ – not a press on the row, too large for that.
 */
export function PeopleLeft({ draft, className }: { draft: GroupDraft; className?: string }) {
  const people = usePeople();
  const left = people.filter((person) => !draft.picked.includes(person.id));
  const fold = searchFold(draft.query.trim());
  const shown = left.filter((person) => !fold || searchFold(person.name).includes(fold));
  // Who is let go grows in, not who a search brings back (as `AreasList`).
  const came = useCameIn(left.map((person) => person.id));
  if (people.length > 0 && left.length === 0)
    return (
      <Empty
        icon={UsersIcon}
        title={t('Alle ausgewählt')}
        message={t('Das ganze Team ist dabei.')}
      />
    );
  return (
    <GridList
      aria-label={t('Personen der neuen Gruppe')}
      renderEmptyState={() => (fold ? <NoHits /> : null)}
      className={cn('w-full', pageRowsClass, className)}
    >
      {shown.map((person) => (
        <MovingGridListItem
          key={person.id}
          id={person.id}
          textValue={person.name}
          appear={came.has(person.id)}
          className={cn(pageRowClass, 'flex gap-3')}
        >
          <PersonPush draft={draft} person={person} leaves>
            <PersonWords person={person} />
            <PersonButton draft={draft} person={person} />
          </PersonPush>
        </MovingGridListItem>
      ))}
    </GridList>
  );
}

/**
 * Its name, typed in the page's title where it will stand – no field around it (as `NewAreaRow`).
 * Enter makes the group, Esc leaves it.
 */
export function GroupName({ draft }: { draft: GroupDraft }) {
  return (
    <Input
      value={draft.name}
      onChange={(event) => draft.setName(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        if (event.key === 'Enter') draft.save();
        else draft.end();
      }}
      maxLength={MAX_CHAT_NAME}
      placeholder={t('Neue Gruppe')}
      aria-label={t('Name der neuen Gruppe')}
      className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
    />
  );
}

/** The column while a group is drafted: the field to find people, then the people to pick. */
export function GroupDraftList({ draft }: { draft: GroupDraft }) {
  return (
    <div className={cn('w-full', pageRowsClass)}>
      {/* In the column's search's place, now the field to find people. */}
      <ColumnSearch
        value={draft.query}
        onChange={draft.setQuery}
        onLeave={draft.end}
        autoFocus
        label={t('Personen für die neue Gruppe suchen')}
        placeholder={t('Personen suchen …')}
      />
      <GroupPeople draft={draft} />
    </div>
  );
}

/**
 * Those picked, in the order they were, each with a button that takes them out: beside the column,
 * on a narrow page under its own tab, where the search finds among them too (`searched`).
 */
export function PickedPeople({
  draft,
  where,
  searched = false,
  className,
}: {
  draft: GroupDraft;
  /** Said while nobody is picked: where to. */
  where: string;
  searched?: boolean;
  className?: string;
}) {
  const people = usePeople();
  const picked = draft.picked.flatMap((id) => people.find((person) => person.id === id) ?? []);
  const came = useCameIn(draft.picked);
  if (picked.length === 0)
    return <Empty icon={UsersIcon} title={t('Noch niemand ausgewählt')} message={where} />;
  const fold = searched ? searchFold(draft.query.trim()) : '';
  return (
    <GridList
      aria-label={t('Ausgewählte Personen')}
      renderEmptyState={() => <NoHits />}
      className={cn('w-full', pageRowsClass, className)}
    >
      {picked
        .filter((person) => !fold || searchFold(person.name).includes(fold))
        .map((person) => (
          <MovingGridListItem
            key={person.id}
            id={person.id}
            textValue={person.name}
            appear={came.has(person.id)}
            className={cn(pageRowClass, 'flex gap-3')}
          >
            <PersonPush draft={draft} person={person} leaves>
              <PersonWords person={person} />
              <PersonButton draft={draft} person={person} />
            </PersonPush>
          </MovingGridListItem>
        ))}
    </GridList>
  );
}

/** Beside the column: the new group's page, its head with its sign, its name typed in the title's place. */
export function GroupDraftPage({ draft }: { draft: GroupDraft }) {
  const ui = useCloud();
  return (
    <CloudPage
      docTitle={t('Neue Gruppe')}
      title={<GroupName draft={draft} />}
      lead={<GroupMark />}
      cover={DEFAULT_COVER}
      crumbs={[
        { label: t('Team'), to: routes.cloudTeam(ui.workspace.id) },
        { label: t('Neue Gruppe') },
      ]}
      nodes={[]}
      fill
    >
      {() => <PickedPeople draft={draft} where={t('Wähle links, wer in die Gruppe soll.')} />}
    </CloudPage>
  );
}
