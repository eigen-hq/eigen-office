import { useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { SenderAgent, SenderArea, SenderPinKind } from '@slider/shared';
import {
  AgentFace,
  AreaMarkOf,
  areasShown,
  useClosedAreas,
  useDeleteAgentAction,
} from '@/features/cloud';
import { canCreateDecks } from '@/features/workspaces';
import { cn, ContextMenu, Icon, SegmentedControl, type IconName } from '@/ui';
import { accentColor, onAccentClass } from '@/lib/accent';
import { useMailThreads, useOwnColor } from '@/lib/api';
import { routes } from '@/lib/routes';
import { BarHandle } from '@/shell/BarHandle';
import { BarStartAction, BarStartLink } from '@/shell/BarStartLink';
import { useOpenSearchPage } from '@/shell/SearchOpener';
import { SideBarFoot, SideBarHead, SideBarSearchRow, useSearchUnfold } from '@/shell/SideBarHead';
import { SideBarPlaces } from '@/shell/SideBarPlaces';
import {
  areasHeight,
  SIDEBAR_MARK,
  SIDEBAR_ROW_HEIGHT,
  SideBarFolded,
  sideBarFoldedRow,
  sideBarHide,
  SideBarMark,
  sideBarNav,
  sideBarRow,
  useAreasRoom,
  useSideBarFolded,
  useSideBarSizes,
} from '@/shell/SideBar';
import { useSender } from '../hooks/useSender';
import { useUnreadNow } from '../hooks/useUnreadNow';
import { chatsOf } from '../lib/direct';
import { isMailChat, mailGroupName, unreadMailOf, withMailChats } from '../lib/mail';
import { useWorkspaceDrafts } from '../hooks/useWorkspaceDrafts';
import { isNewKind, newKinds } from '../lib/new';
import { useMuteAction } from '../hooks/useMuteAction';
import { useUnreadAction } from '../hooks/useUnreadAction';
import { PersonFace } from './PersonFace';
import { usePinAction } from '../hooks/usePinAction';
import { ROW_MENU_CLASS, useRowMenu } from '../hooks/useRowMenu';
import { pinKindOf } from '../lib/pins';
import { MutedMark, PinnedMark } from './PinnedMark';

/** Where the bar's handles stand, as Cloud's (`slider.cloud.barSizes`) – its places differ. */
const SIZES_KEY = 'slider.sender.barSizes';

/** What is unread: a count in one's own colour (Einstellungen), „@“ when someone wrote one's name. */
export function Unread({ count, mentioned }: { count: number; mentioned?: boolean }) {
  const color = useOwnColor();
  if (count === 0 && !mentioned) return null;
  return (
    <span
      aria-label={mentioned ? `${count} ungelesen, du bist erwähnt` : `${count} ungelesen`}
      className={cn(
        'flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-micro font-semibold tabular-nums',
        color ? onAccentClass(color) : 'bg-logo text-white',
      )}
      style={color ? { backgroundColor: accentColor(color) } : undefined}
    >
      {mentioned && count === 0 ? '@' : count}
    </span>
  );
}

/** A conversation's row – an area's, a channel's, a person's, a group's or an agent's. */
function Row({
  to,
  mark,
  name,
  unread = 0,
  mentioned = false,
  indent = 0,
  end,
  title,
  pin,
  muted,
  agent,
  alsoAt,
}: {
  to: string;
  mark: ReactNode;
  name: string;
  unread?: number;
  mentioned?: boolean;
  /** How far it stands in: an area under another, a channel under its area – a step each. */
  indent?: number;
  /** Room at its end for a button over it (an area's toggle). */
  end?: boolean;
  title?: string;
  /** A chat: its menu (right click, long press) pins it to the top of the list or lets it go. */
  pin?: { kind: SenderPinKind; id: string; pinnedAt?: string | null };
  /** A conversation: „Stummschalten“ in that menu; muted, its count goes (an „@“ still shows). */
  muted?: { id: string; muted?: boolean };
  /** An agent's chat: „Löschen“ in that menu too, for who may. */
  agent?: SenderAgent;
  /** Another page that is one of its tabs – the workspace's chat's „Bereiche“: marked there too. */
  alsoAt?: string;
}) {
  const ui = useSender();
  const folded = useSideBarFolded();
  const { pathname } = useLocation();
  const menu = useRowMenu();
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const muteAction = useMuteAction(ui.workspace.id, ui.notify);
  const unreadAction = useUnreadAction(ui.workspace.id, ui.notify);
  const quiet = Boolean(muted?.muted);
  const shown = quiet ? 0 : unread;
  const remove = useDeleteAgentAction({
    agent: agent ?? null,
    to,
    homePath: ui.homePath,
    workspaceId: ui.workspace.id,
    notify: ui.notify,
  });
  return (
    <>
      <NavLink
        to={to}
        title={folded ? name : title}
        {...(pin ? menu.props : {})}
        className={({ isActive }) =>
          cn(
            sideBarRow({ isActive: isActive || pathname === alsoAt }, shown > 0 || mentioned),
            'h-8',
            folded && sideBarFoldedRow,
            end && !folded && 'pr-8',
            pin && ROW_MENU_CLASS,
          )
        }
        // A step of 16px per level, as Cloud's areas under another.
        style={indent > 0 && !folded ? { paddingLeft: 10 + indent * 16 } : undefined}
      >
        <SideBarMark>{mark}</SideBarMark>
        <span className={cn('min-w-0 flex-1 truncate', folded && sideBarHide)}>{name}</span>
        {pin?.pinnedAt && <PinnedMark className={cn(folded && sideBarHide)} />}
        {quiet && <MutedMark className={cn(folded && sideBarHide)} />}
        <span className={cn('flex', folded && sideBarHide)}>
          <Unread count={shown} mentioned={mentioned} />
        </span>
      </NavLink>
      {pin && menu.at && (
        <ContextMenu
          label={`Aktionen für „${name}“`}
          actions={[
            pinAction(pin.kind, pin.id, pin.pinnedAt),
            ...(muted
              ? [
                  unreadAction(
                    { id: muted.id, unread, mentioned, muted: muted.muted },
                    pathname.startsWith(to) ? ui.homePath : undefined,
                  ),
                  muteAction(muted),
                ]
              : []),
            ...remove.actions,
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
      {remove.dialog}
    </>
  );
}

/** One of the places over the areas – „Post“, „Entwürfe“ – as Cloud's: 34px, a plain count. */
function PlaceRow({
  to,
  icon,
  count,
  children,
}: {
  to: string;
  icon: IconName;
  count?: number;
  children: string;
}) {
  const folded = useSideBarFolded();
  // „Neu“'s page stands over the page it was opened from (`?neu=`): that one is not where one is.
  const [params] = useSearchParams();
  const away = isNewKind(params.get('neu'));
  return (
    <NavLink
      to={to}
      title={folded ? children : undefined}
      {...(away ? { 'aria-current': false as const } : {})}
      className={(state) =>
        cn(sideBarRow({ isActive: state.isActive && !away }), folded && sideBarFoldedRow)
      }
    >
      <Icon name={icon} size={18} />
      <span className={cn('min-w-0 flex-1 truncate', folded && sideBarHide)}>{children}</span>
      {count ? (
        <span className={cn('text-xs text-fg-subtle tabular-nums', folded && sideBarHide)}>
          {count}
        </span>
      ) : null}
    </NavLink>
  );
}

/**
 * An area as Cloud's bar shows it – its mark, a step in under the one it lies in, a toggle where
 * areas lie under it – leading to its own channel; its other channels follow, a step further in.
 */
function AreaRows({
  area,
  depth,
  open,
  onToggle,
}: {
  area: SenderArea;
  depth: number;
  /** Whether the areas under it show; `null`: it has none. */
  open: boolean | null;
  onToggle: () => void;
}) {
  const ui = useSender();
  const folded = useSideBarFolded();
  const [own, ...more] = area.channels;
  if (!own) return null;
  const toggles = open !== null && !folded;
  return (
    <>
      <div className="group/area relative flex shrink-0 flex-col">
        <Row
          to={ui.pathOf(own)}
          name={area.name}
          unread={own.unread}
          mentioned={own.mentioned}
          muted={own}
          indent={depth}
          end={toggles}
          alsoAt={area.root ? ui.areasPath : undefined}
          mark={<AreaMarkOf area={area} size="md" workspace={ui.workspace} />}
        />
        {toggles && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={
              open
                ? `Unterbereiche von ${area.name} einklappen`
                : `Unterbereiche von ${area.name} ausklappen`
            }
            onClick={onToggle}
            className="absolute top-1.5 right-1 flex size-6 items-center justify-center rounded-chip text-fg-subtle transition-colors hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          >
            <Icon name={open ? 'expandMore' : 'chevronRight'} size={16} />
          </button>
        )}
      </div>
      {more.map((channel) => (
        <Row
          key={channel.id}
          indent={depth + 1}
          to={ui.pathOf(channel)}
          name={channel.name}
          unread={channel.unread}
          mentioned={channel.mentioned}
          muted={channel}
          mark={<Icon name="chatBubble" size={18} />}
        />
      ))}
    </>
  );
}

function AgentRow({ agent }: { agent: SenderAgent }) {
  const ui = useSender();
  return (
    <Row
      to={ui.agentPath(agent.id)}
      name={agent.title}
      title={agent.title}
      unread={agent.unread}
      pin={{ kind: pinKindOf(agent), id: agent.id, pinnedAt: agent.pinnedAt }}
      agent={agent}
      // Where it belongs at its corner and, at work, the light round it – as on Cloud's side bar.
      mark={
        <AgentFace
          agent={agent}
          size={SIDEBAR_MARK}
          showArea
          areas={ui.home?.areas}
          workspace={ui.workspace}
          working={agent.running}
          className="rounded-mark"
        />
      }
    />
  );
}

/** Where „Neu“ leads: the page where what is new is picked – an agent first, where one may. */
function useNewPath() {
  const ui = useSender();
  const [first = 'gruppe'] = newKinds(canCreateDecks(ui.workspace.role));
  return ui.newPath(first);
}

/**
 * Sender's start, as Cloud's „Aktuell“: what is unread and what happened. „Neu“ is a plus at its
 * right end, there on hover (folded: a right click on the start opens its page).
 */
function StartButton() {
  const ui = useSender();
  const folded = useSideBarFolded();
  const navigate = useNavigate();
  const newPath = useNewPath();
  // Under „Neu“'s page (`?neu=`) the page it was opened from is not where one is.
  const [params] = useSearchParams();
  // What is unread – the count of „Aktuell“'s „Ungelesen“, the same as Cloud's start.
  const unread = useUnreadNow().unread.data?.items.length ?? 0;
  return (
    <BarStartLink
      to={routes.messages(ui.workspace.id)}
      label="Aktuell"
      count={unread}
      away={isNewKind(params.get('neu'))}
      folded={folded}
      action={<BarStartAction icon="add" label="Neu" onClick={() => void navigate(newPath)} />}
    />
  );
}

type DirectFilter = 'all' | 'people' | 'agents';
const DIRECT_FILTERS: { value: DirectFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'people', label: 'Personen' },
  { value: 'agents', label: 'Agenten' },
];

/**
 * Sender's side bar – Cloud's (`CloudSidebar`) with Sender's places only: its start with „Neu“,
 * „Post“ and „Entwürfe“, the areas with their channels, then the chats – people, groups and agents
 * as one list, the latest first, pinned ones above them (their menu: right click, long press),
 * what is unread bold with its count – with a filter over them. Beside the page it folds to its
 * icons as Cloud's does, by the same setting.
 */
export function SenderSidebar({
  className,
  folded = false,
  onFold,
  search,
}: {
  className?: string;
  /** Icons alone (where the bar stands beside the page). */
  folded?: boolean;
  /** None: no fold button (the panel on narrow screens). */
  onFold?: (folded: boolean) => void;
  /** Beside the page (wide, no header): the search for the bar's second row – as in Cloud. */
  search?: ((typing: boolean) => ReactNode) | undefined;
}) {
  const ui = useSender();
  const openSearch = useOpenSearchPage(ui.workspace.id);
  const { typing, unfold } = useSearchUnfold(folded, onFold, openSearch);
  const home = ui.home;
  const navigate = useNavigate();
  const newPath = useNewPath();
  // One list: a person, a few people and an agent are all someone one writes with.
  // A mail a colleague is on stands among them, as a group would.
  const threads = useMailThreads(ui.workspace.id).data;
  const all = withMailChats(chatsOf(home), threads);
  // „Personen“: everyone one writes with who is not an agent – groups and mails with people too.
  const [who, setWho] = useState<DirectFilter>('all');
  const direct = all.filter((each) =>
    who === 'all' ? true : (!isMailChat(each) && 'title' in each) === (who === 'agents'),
  );
  const drafts = useWorkspaceDrafts();
  const [closedAreas, toggleArea] = useClosedAreas();
  const shownAreas = areasShown(home?.areas ?? [], closedAreas);
  const [sizes, setSizes] = useSideBarSizes(SIZES_KEY);
  const placesRef = useRef<HTMLDivElement>(null);
  const areasRef = useRef<HTMLDivElement>(null);
  // Its rows: each area's own and its other channels – a channel added or gone measures anew.
  const areaRows = shownAreas.reduce((sum, { area }) => sum + area.channels.length, 0);
  const { eight, squeezed } = useAreasRoom(areasRef, areaRows, folded);
  return (
    <SideBarFolded value={folded}>
      <nav aria-label="Sender" className={cn(sideBarNav(folded), !search && 'pb-4', className)}>
        {/* The app, the workspace, the fold button and the search – as in Cloud. */}
        {search && (
          <>
            <SideBarHead />
            <SideBarSearchRow search={search} onFold={onFold} typing={typing} />
          </>
        )}
        {/* The start with „Neu“ as a plus at its end, as in Cloud – and on its right click.
          Its search is the header's (`SenderLayout`). */}
        <div
          className="flex shrink-0"
          onContextMenu={(event) => {
            event.preventDefault();
            void navigate(newPath);
          }}
        >
          <StartButton />
        </div>
        {/* The places, whole by default; the handle under them gives the areas more room. */}
        <div
          ref={placesRef}
          className="scrollbar-none mt-2 flex shrink-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto"
          style={sizes.places === null ? undefined : { height: sizes.places }}
        >
          {/* Right click › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
          <SideBarPlaces
            app="sender"
            places={[
              {
                // Mail from outside: one's mailboxes' conversations without a colleague on them.
                id: 'mail',
                label: 'Post',
                icon: 'mail',
                row: (
                  <PlaceRow to={ui.mailPath} icon="mail" count={unreadMailOf(threads)}>
                    Post
                  </PlaceRow>
                ),
              },
              {
                // What was written in any chat and not sent – across areas, groups and people.
                id: 'drafts',
                label: 'Entwürfe',
                icon: 'edit',
                row: (
                  <PlaceRow to={ui.draftsPath} icon="edit" count={drafts.length}>
                    Entwürfe
                  </PlaceRow>
                ),
              },
              {
                // Everyone of the workspace – on at first (Cloud has it off), „Anpassen“.
                id: 'contacts',
                label: 'Kontakte',
                icon: 'person',
                row: (
                  <PlaceRow to={routes.messagesContacts(ui.workspace.id)} icon="person">
                    Kontakte
                  </PlaceRow>
                ),
              },
            ]}
          />
        </div>
        <BarHandle
          label="Orte und Bereiche"
          target={placesRef}
          onSize={(height) => setSizes({ places: height })}
          onReset={() => setSizes({ places: null })}
        />
        {/* Areas and chats scroll each on their own: the areas show their first eight rows (or
          as many as the handle under them says), the chats take the rest. */}
        <div
          ref={areasRef}
          className="scrollbar-none flex min-h-0 shrink grow-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto"
          style={areasHeight(sizes, eight, all.length > 0)}
        >
          {shownAreas.map(({ area, depth, open }) => (
            <AreaRows
              key={area.id}
              area={area}
              depth={depth}
              open={open}
              onToggle={() => toggleArea(area.id)}
            />
          ))}
        </div>
        {home &&
          (squeezed ? (
            <div className="h-4 shrink-0" />
          ) : (
            <BarHandle
              label="Bereiche und Chats"
              target={areasRef}
              min={SIDEBAR_ROW_HEIGHT}
              onSize={(height) => setSizes({ areas: height })}
              // Back to the first eight – there, all of them.
              onReset={() => setSizes({ areas: sizes.areas === null ? 'all' : null })}
            />
          ))}
        {home && (
          <SegmentedControl
            label="Direkt zeigen"
            size="sm"
            fill
            value={who}
            onChange={setWho}
            segments={DIRECT_FILTERS}
            className={cn('mb-1 shrink-0', folded && sideBarHide)}
          />
        )}
        <div className="scrollbar-none flex min-h-0 flex-1 basis-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto">
          {direct.map((each) =>
            isMailChat(each) ? (
              <Row
                key={each.id}
                to={ui.mailThreadPath(each.id)}
                name={mailGroupName(each)}
                unread={each.unread}
                title="Mail mit Leuten von außerhalb"
                mark={<Icon name="groups" size={18} />}
                pin={{ kind: pinKindOf(each), id: each.id, pinnedAt: each.pinnedAt }}
              />
            ) : 'title' in each ? (
              <AgentRow key={each.id} agent={each} />
            ) : (
              <Row
                key={each.id}
                to={ui.pathOf(each)}
                name={each.name}
                unread={each.unread}
                mentioned={each.mentioned}
                pin={{ kind: pinKindOf(each), id: each.id, pinnedAt: each.pinnedAt }}
                muted={each}
                mark={
                  each.person ? (
                    <PersonFace
                      person={each.person}
                      size={SIDEBAR_MARK}
                      workspaceId={ui.workspace.id}
                    />
                  ) : (
                    <Icon name="groups" size={18} />
                  )
                }
              />
            ),
          )}
          {home && direct.length === 0 && (
            <p
              className={cn(
                'px-2.5 py-1 text-xs leading-4.5 text-fg-subtle',
                folded && sideBarHide,
              )}
            >
              {who === 'agents' ? 'Noch kein Agent.' : 'Schreib jemandem aus dem Workspace.'}
            </p>
          )}
        </div>
        {search && <SideBarFoot onSearch={unfold} />}
      </nav>
    </SideBarFolded>
  );
}
