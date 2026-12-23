import { createContext, useContext, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Input } from 'react-aria-components';
import { searchFold, type AccountAuthor, type ChatChannel } from '@slider/shared';
import { DEFAULT_COVER, GroupMark, PersonFace, useChatOrNull } from '@/features/chat';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldSeparator } from '@/components/ui/field';
import { GridList, GridListHeader, GridListItem, GridListSection } from '@/components/ui/grid-list';
import { useCreateChatGroup, useOpenChatDirect } from '@/lib/api';
import { pageRowClass, pageRowsClass, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { CloudPage } from './CloudPage';
import { ColumnSearch } from './ColumnSearch';

/*
 * „Neue Gruppe“ in „Team“'s column (the user, 2026-12-21): the column's search finds
 * people, the people get a checkbox – those picked above the line, the others under it – and
 * beside it the new group's page: its sign, its name typed where a chat's name stands. „Erstellen“
 * (or Enter in the name) makes it; one person alone opens the chat with them. Esc, or going
 * elsewhere, and it is gone.
 */

interface Draft {
  picked: string[];
  setPicked: (ids: string[]) => void;
  query: string;
  setQuery: (query: string) => void;
  name: string;
  setName: (name: string) => void;
  end: () => void;
}

const GroupDraftContext = createContext<{
  draft: Draft | null;
  start: () => void;
} | null>(null);

export function GroupDraftProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const end = () => {
    setOpen(false);
    setPicked([]);
    setQuery('');
    setName('');
  };
  // Another page opened: the draft goes.
  const { pathname } = useLocation();
  const [openedAt, setOpenedAt] = useState(pathname);
  if (openedAt !== pathname) {
    setOpenedAt(pathname);
    setOpen(false);
  }
  const draft = open ? { picked, setPicked, query, setQuery, name, setName, end } : null;
  return (
    <GroupDraftContext.Provider
      value={{
        draft,
        start: () => {
          end();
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

/** The column while a group is drafted: the field to find people, then the people to pick. */
export function GroupDraftList({ draft }: { draft: Draft }) {
  const ui = useCloud();
  const people = usePeople();
  const fold = searchFold(draft.query.trim());
  const picked = people.filter((person) => draft.picked.includes(person.id));
  const others = people.filter(
    (person) =>
      !draft.picked.includes(person.id) && (!fold || searchFold(person.name).includes(fold)),
  );
  const row = (person: AccountAuthor) => (
    <GridListItem
      key={person.id}
      id={person.id}
      textValue={person.name}
      className={cn(pageRowClass, 'flex cursor-pointer gap-3')}
    >
      <span className={rowMarkClass}>
        <PersonFace person={person} size="sm" workspaceId={ui.workspace.id} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
      <span className={rowMarkClass}>
        <Checkbox slot="selection" />
      </span>
    </GridListItem>
  );
  return (
    <div className={cn('w-full', pageRowsClass)}>
      {/* In the column's search's place, now the field to find people. */}
      <ColumnSearch
        value={draft.query}
        onChange={draft.setQuery}
        onLeave={draft.end}
        autoFocus
        label="Personen für die neue Gruppe suchen"
        placeholder="Personen suchen …"
      />
      <GridList
        aria-label="Personen der neuen Gruppe"
        selectionMode="multiple"
        selectedKeys={draft.picked}
        onSelectionChange={(keys) =>
          draft.setPicked(
            keys === 'all' ? people.map((person) => person.id) : [...keys].map(String),
          )
        }
        className={cn('w-full', pageRowsClass)}
      >
        {picked.map(row)}
        {/* Picked above, the others under the line – once some are picked. */}
        <GridListSection aria-label="Weitere Personen" className={pageRowsClass}>
          {picked.length > 0 && others.length > 0 ? (
            <GridListHeader className={cn('flex items-center', rowHeightClass)}>
              <FieldSeparator className="w-full">Weitere Personen</FieldSeparator>
            </GridListHeader>
          ) : null}
          {others.map(row)}
        </GridListSection>
      </GridList>
    </div>
  );
}

/** Beside the column: the new group's head – its sign, its name typed in the title's place. */
export function NewGroupPage({ draft }: { draft: Draft }) {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const navigate = useNavigate();
  const create = useCreateChatGroup(ui.workspace.id);
  const open = useOpenChatDirect(ui.workspace.id);
  const busy = create.isPending || open.isPending;
  const save = () => {
    const [first, ...more] = draft.picked;
    if (!chatUi || !first || busy) return;
    const show = (channel: ChatChannel) => {
      draft.end();
      void navigate(chatUi.pathOf(channel));
    };
    const failed = (error: Error) => ui.notify(error.message, 'danger');
    if (more.length > 0) {
      create.mutate(
        { name: draft.name, userIds: draft.picked },
        { onSuccess: show, onError: failed },
      );
      return;
    }
    // One person alone: the chat with them, as „Neue Gruppe“ does.
    const known = chatUi.home?.direct.find((each) => each.person?.id === first);
    if (known) show(known);
    else open.mutate(first, { onSuccess: show, onError: failed });
  };
  return (
    <CloudPage
      docTitle="Neue Gruppe"
      title={
        <Input
          value={draft.name}
          onChange={(event) => draft.setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              save();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              draft.end();
            }
          }}
          maxLength={80}
          placeholder="Gruppenname"
          aria-label="Name der neuen Gruppe"
          // As the name itself, typed where it will stand – no field around it (as `NewAreaRow`).
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      }
      lead={<GroupMark />}
      cover={DEFAULT_COVER}
      actions={
        <Button onPress={save} isDisabled={draft.picked.length === 0 || busy}>
          Erstellen
        </Button>
      }
      crumbs={[{ label: 'Team' }, { label: 'Neue Gruppe' }]}
      nodes={[]}
      fill
    >
      {() => null}
    </CloudPage>
  );
}
