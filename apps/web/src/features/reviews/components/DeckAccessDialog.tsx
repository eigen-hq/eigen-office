import { useId, useMemo, useState, type ReactNode } from 'react';
import type { CloudArea, Deck, DeckAccess, WorkspaceMember } from '@slider/shared';
import { pluralize } from '@/lib/format';
import {
  useCloudHome,
  useDeckAccess,
  useMembers,
  usePlaceDecks,
  useUpdateDeckAccess,
} from '@/lib/api';
import { useAccount } from '@/features/auth';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Dialog,
  ErrorText,
  Icon,
  LoadingState,
  RadioCard,
  RadioGroup,
  TextField,
} from '@/ui';

/** Why a member can't be taken off the list – shown as the row's tooltip. */
const lockedReason = (member: WorkspaceMember, ownerId: string): string | null =>
  member.userId === ownerId
    ? 'Hat die Präsentation angelegt'
    : member.role === 'admin'
      ? 'Admin des Workspace'
      : null;

const matches = (member: WorkspaceMember, query: string) =>
  member.name.toLowerCase().includes(query) || member.email.toLowerCase().includes(query);

/**
 * "Zugriff einschränken …" in a deck's ⋯ / right-click menu (managers only): everyone in the
 * workspace may open the review, or only the people ticked here. Whoever added the review and
 * the workspace's admins always may – their rows stay ticked and can't be changed.
 *
 * Said by who added it, the answer is also where it lies in Cloud (`setDeckAccess` on the
 * server), and each answer says so: everyone – the workspace's own area; chosen people – one's own files,
 * shared with them. Are all of them the people of one area, the dialog offers to put it there.
 */
export function DeckAccessDialog({
  deck,
  onClose,
  onSaved,
  onPlaced,
}: {
  deck: Deck;
  onClose: () => void;
  /** After saving, with what now applies and what did before – for a toast. */
  onSaved: (access: DeckAccess, before: DeckAccess) => void;
  /** Put into an area instead: its name, for a toast. */
  onPlaced?: (areaName: string) => void;
}) {
  const { workspaces } = useAccount();
  const workspaceName =
    workspaces.find((workspace) => workspace.id === deck.workspaceId)?.name ?? 'diesem Workspace';
  const access = useDeckAccess(deck.id);
  const members = useMembers(deck.workspaceId);

  const loading = access.isPending || members.isPending;
  const failed = access.error ?? members.error;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Zugriff auf „${deck.title}“`}
      description="Wer die Präsentation angelegt hat und die Admins haben immer Zugriff."
      className="w-[min(520px,calc(100vw-32px))]"
    >
      {failed && !(access.data && members.data) ? (
        <ErrorText role="alert">{failed.message}</ErrorText>
      ) : loading || !access.data || !members.data ? (
        <LoadingState padding="sm" />
      ) : (
        <AccessForm
          deck={deck}
          workspaceName={workspaceName}
          access={access.data}
          members={members.data}
          onClose={onClose}
          onSaved={onSaved}
          onPlaced={onPlaced}
        />
      )}
    </Dialog>
  );
}

/** The loaded form: starts from the saved access, sends the whole list on "Speichern". */
function AccessForm({
  deck,
  workspaceName,
  access,
  members,
  onClose,
  onSaved,
  onPlaced,
}: {
  deck: Deck;
  workspaceName: string;
  access: DeckAccess;
  members: WorkspaceMember[];
  onClose: () => void;
  onSaved: (access: DeckAccess, before: DeckAccess) => void;
  onPlaced?: ((areaName: string) => void) | undefined;
}) {
  const { user } = useAccount();
  // Where it lies follows the answer only for who added it (nobody files into another's files).
  const mine = deck.owner.id === user.id;
  const areas = useCloudHome(deck.workspaceId).data?.areas;
  const place = usePlaceDecks();
  const update = useUpdateDeckAccess(deck.id, deck.workspaceId);
  const [restricted, setRestricted] = useState(access.restricted);
  const [selected, setSelected] = useState(() => new Set(access.userIds));
  const [query, setQuery] = useState('');
  // Opening on a restricted review starts in the search; otherwise on the ticked answer. Picking
  // "Nur ausgewählte Personen" later keeps the focus on that radio (no jump while arrowing).
  const [searchFirst, setSearchFirst] = useState(access.restricted);
  const listId = useId();

  // Those who always have access first (owner, then admins), then everyone else as listed.
  const rows = useMemo(
    () =>
      members
        .map((member) => ({ member, reason: lockedReason(member, deck.owner.id) }))
        .sort(
          (a, b) =>
            Number(b.member.userId === deck.owner.id) - Number(a.member.userId === deck.owner.id) ||
            Number(b.reason !== null) - Number(a.reason !== null),
        ),
    [members, deck.owner.id],
  );
  const needle = query.trim().toLowerCase();
  const visible = needle ? rows.filter(({ member }) => matches(member, needle)) : rows;
  // Only current members count – someone who left since is dropped on saving. An admin's own
  // grant from before they became admin is kept, so it still applies should they step down.
  const chosen = rows
    .filter(({ member }) => member.userId !== deck.owner.id && selected.has(member.userId))
    .map(({ member }) => member.userId);

  // All chosen are people of one area (the smallest such): it could simply lie there.
  const fitting = mine && restricted && chosen.length > 0 ? areaOf(areas ?? [], chosen) : null;

  const toggle = (userId: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });

  const choose = (next: boolean) => {
    setSearchFirst(false);
    setRestricted(next);
  };

  const save = () =>
    update.mutate(
      { restricted, userIds: chosen },
      { onSuccess: (saved) => onSaved(saved, access) },
    );

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!update.isPending) save();
      }}
    >
      <RadioGroup
        label="Wer die Präsentation öffnen darf"
        labelClassName="sr-only"
        value={restricted ? 'chosen' : 'all'}
        onChange={(next) => choose(next === 'chosen')}
      >
        <RadioCard
          value="all"
          autoFocus={!access.restricted}
          icon="person"
          title={`Alle in ${workspaceName}`}
          description={
            mine
              ? `Jedes Mitglied des Workspace kann sie öffnen. Sie liegt in „${workspaceName}“ oder in dem Bereich, in dem sie schon ist.`
              : 'Jedes Mitglied des Workspace kann die Präsentation öffnen.'
          }
        />
        <RadioCard
          value="chosen"
          icon="lock"
          title="Nur ausgewählte Personen"
          description={
            mine
              ? 'Nur wen du unten auswählst und die Admins. Sie liegt in deinen Dateien, die Ausgewählten finden sie unter „Geteilt“.'
              : 'Nur wen du unten auswählst, dazu wer sie angelegt hat und die Admins.'
          }
        />
      </RadioGroup>

      {restricted && (
        <div className="flex flex-col gap-3">
          <TextField
            type="search"
            aria-label="Personen suchen"
            aria-controls={listId}
            placeholder="Name oder E-Mail suchen"
            icon="search"
            autoFocus={searchFirst}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Enter while searching is not „Speichern“.
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
          <p className="text-xs text-fg-subtle" aria-live="polite">
            {pluralize(chosen.length, 'Person', 'Personen')} ausgewählt
          </p>
          <ul
            id={listId}
            aria-label="Mitglieder"
            className="-mx-2 flex max-h-72 flex-col overflow-y-auto overscroll-contain"
          >
            {visible.map(({ member, reason }) => (
              <MemberCheckRow
                key={member.userId}
                member={member}
                self={member.userId === user.id}
                lockedReason={reason}
                checked={reason !== null || selected.has(member.userId)}
                onChange={(on) => toggle(member.userId, on)}
              />
            ))}
            {visible.length === 0 && (
              <li className="px-2 py-3 text-body text-fg-subtle">Niemand gefunden</li>
            )}
          </ul>
        </div>
      )}

      {fitting && (
        <div className="flex items-center gap-3 rounded-control bg-surface-1 px-3 py-2.5">
          <Icon name="workspaces" size={18} className="shrink-0 text-fg-muted" />
          <p className="min-w-0 flex-1 text-xs text-fg-muted">
            Alle Ausgewählten sind im Bereich „{fitting.name}“. Dort sehen sie alle aus dem Bereich.
          </p>
          <Button
            variant="secondary"
            size="sm"
            loading={place.isPending}
            onClick={() =>
              place.mutate(
                { deckIds: [deck.id], target: { areaId: fitting.id } },
                {
                  onSuccess: () => {
                    onPlaced?.(fitting.name);
                    onClose();
                  },
                },
              )
            }
          >
            In den Bereich legen
          </Button>
        </div>
      )}

      {(update.error ?? place.error) && (
        <ErrorText role="alert" size="xs">
          {(update.error ?? place.error)?.message}
        </ErrorText>
      )}

      {/* Wraps on narrow screens instead of pushing "Abbrechen" off the start edge. */}
      <footer className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Abbrechen
        </Button>
        <Button type="submit" loading={update.isPending}>
          Speichern
        </Button>
      </footer>
    </form>
  );
}

/**
 * The area for its people only that holds everyone chosen and the fewest others – where the
 * presentation could lie instead of being shared one by one. One must be allowed to file there.
 */
function areaOf(areas: readonly CloudArea[], chosen: readonly string[]): CloudArea | null {
  const fits = areas.filter(
    (area) =>
      area.visibility === 'members' &&
      area.access !== 'view' &&
      chosen.every((id) => area.members.some((member) => member.id === id)),
  );
  return fits.sort((a, b) => a.members.length - b.members.length)[0] ?? null;
}

/** A member with a tick box; owner and admins stay ticked ("hat immer Zugriff"). */
function MemberCheckRow({
  member,
  self,
  lockedReason,
  checked,
  onChange,
}: {
  member: WorkspaceMember;
  self: boolean;
  lockedReason: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const locked = lockedReason !== null;
  const id = useId();
  return (
    <li title={lockedReason ?? undefined} className="flex items-center gap-3 px-2 py-2">
      <Checkbox id={id} checked={checked} disabled={locked} onChange={onChange} />
      <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar author={{ ...member, type: 'owner' }} size={32} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-body font-medium text-fg">
              {member.name}
              {self && <span className="font-normal text-fg-subtle"> (du)</span>}
            </span>
            {member.role === 'admin' && <Badge>Admin</Badge>}
          </span>
          <span className="truncate text-xs text-fg-subtle">{member.email}</span>
        </span>
        {locked && <LockedNote>hat immer Zugriff</LockedNote>}
      </label>
    </li>
  );
}

function LockedNote({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-xs text-fg-subtle">{children}</span>;
}
