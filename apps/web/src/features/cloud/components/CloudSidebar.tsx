import { use, useState, type ComponentProps, type DragEvent, type HTMLAttributes } from 'react';
import { useLocation, type NavigateOptions } from 'react-router';
import { SharedElementTransition } from 'react-aria-components';
import { type CloudNode, type CloudPin, type MailThreadSummary } from '@slider/shared';
import { usePinCloudNode } from '@/lib/api';
import { useSideBarMoves } from '@/lib/page-give';
import { GroundSlide, useGlide, useGroundSlide } from '@/components/motion';
import { routes } from '@/lib/routes';
import { CallPlace } from '@/features/calls';
import { SideBarFoot, SideBarHead } from '@/shell/SideBarHead';
import { SideBarPlaces, type SideBarPlace } from '@/shell/SideBarPlaces';
import { SideBarMenu, SideBarProfileName, type SideBarEditing } from '@/shell/SideBarProfiles';
import { useSideBarProfiles } from '@/shell/useSideBarProfiles';
import {
  SideBarFolded as Folded,
  sideBarFoldedList,
  sideBarFoldedRow,
  sideBarHide as foldedHide,
  sideBarIcon,
  sideBarNav,
  useFoldLook,
  sideBarRow as rowClass,
} from '@/shell/SideBar';
import { mailGroupName, PinnedMark, Unread, useChatOrNull } from '@/features/chat';
import { IconDot } from '@/components/icon-dot';
import { SidebarGroupLabel } from '@/components/ui/sidebar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Tree,
  TreeCount,
  TreeItem,
  TreeLink,
  type TreeItemRenderProps,
} from '@/components/ui/tree';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { areaColor } from '@/lib/accent';
import { cn } from '@/lib/utils';
import { useCloud, type CloudTarget } from '../hooks/useCloud';
import { currentOf, placeName, usePlaces } from '../hooks/usePlaces';
import { useKeepLastPage } from '../hooks/useLastPages';
import { intoTop } from '../lib/areas';
import { DROP_FAILED, droppedFiles } from '../lib/upload';
import { CommunityFloatCard, useCommunityFloat } from './CommunityFloat';
import { ChatSign, chatName, useChatActions, useChatPath } from './ChatActions';
import { ActionContextMenu } from '@/components/action-menu';
import { FolderIcon, PushPinIcon } from '@phosphor-icons/react';
import type { BarIcon } from '@/shell/SideBarPlaces';
import { t } from '@/lib/i18n';

/**
 * A row of the side bar as a place to drop onto: what is dragged inside the page goes to
 * `onNodes`, files from the desktop to `onFiles` (none: the row takes only the former).
 */
export function useRowDrop({
  enabled = true,
  self,
  onNodes,
  onFiles,
}: {
  enabled?: boolean;
  /** The folder the row stands for: it cannot be dropped onto itself. */
  self?: string;
  onNodes: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
}) {
  const ui = useCloud();
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) =>
    enabled &&
    !ui.dragged().some((node) => node.id === self) &&
    (ui.dragged().length > 0 || (!!onFiles && event.dataTransfer.types.includes('Files')));
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = ui.dragged().length > 0 ? 'move' : 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!accepts(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const nodes = ui.dragged();
        if (nodes.length > 0) {
          ui.setDragged([]);
          onNodes(nodes);
        } else onFiles?.(event.dataTransfer);
      },
    },
  };
}

/** Files dropped from the desktop go up into `target`; what cannot be read is said. */
export function useFilesInto() {
  const ui = useCloud();
  return (data: DataTransfer, target: CloudTarget) => {
    droppedFiles(data).then(
      (files) => ui.upload(files, target),
      () => ui.notify(DROP_FAILED, 'danger'),
    );
  };
}

// Inside the row: the list it stands in scrolls and would cut a frame around it.
const overClass = 'bg-accent text-foreground ring-1 ring-ring/50 ring-inset';

/** A row of the bar on the kit's tree: on the ink where one is, its icon alone when folded. */
const barItemClass =
  (folded: boolean, extra?: (state: TreeItemRenderProps) => string | false | undefined) =>
  (state: TreeItemRenderProps) =>
    cn(
      rowClass({ isActive: state.isCurrent }),
      'gap-0 p-0',
      folded && sideBarFoldedRow,
      extra?.(state),
    );

/** The row's link, as wide as the row: its icon, its name, what it says beside them. */
// Folded, its mark in the row's middle: a 24px avatar wider than the 16px content box overflows
// both sides alike, as it does top and bottom.
const barLinkClass = 'flex min-w-0 flex-1 items-center gap-2 self-stretch';

/**
 * What the tooltip gives its hold on to. No click among it: the card around „Bereiche“
 * (`CommunityFloatCard`) refuses each while it is off – the row led nowhere, folded.
 */
const HeldLink = (props: ComponentProps<typeof TreeLink>) => (
  <TreeLink {...props} onClick={undefined} />
);

/**
 * A row's link; folded, its name stands beside it under the pointer (shadcn's tooltip; the user,
 * 2026-12-28) – over the whole row, so the link fills it, padding and all.
 */
function BarLink({
  name,
  tip = true,
  counted = false,
  className,
  ...props
}: ComponentProps<typeof TreeLink> & {
  name: string;
  /** None where something else opens beside the row under the pointer. */
  tip?: boolean;
  /** A number stands on the icon's corner (`IconDot`): the name beside that, not over it. */
  counted?: boolean;
}) {
  const folded = use(Folded);
  const link = (
    <HeldLink {...props} className={cn(barLinkClass, folded && '-m-2 p-2', className)} />
  );
  // Not a tooltip switched off: React Aria's would still take the link from what opens there.
  if (!tip) return link;
  return (
    <TooltipTrigger isDisabled={!folded}>
      {link}
      {/* The number reaches 10px out of the row: as far from it as else from the row. */}
      <Tooltip placement="right" offset={counted ? 14 : 4}>
        {name}
      </Tooltip>
    </TooltipTrigger>
  );
}

/**
 * What a row of the bar holds, filling it: a place to drop onto (`useRowDrop`'s handlers – React
 * Aria passes no drag events on), a menu's handlers.
 */
function BarRow({
  isCurrent,
  drop,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'className'> & {
  /** Where one is: the ground is in it. */
  isCurrent: boolean;
  drop?: ReturnType<typeof useRowDrop>;
}) {
  return (
    <div
      {...rest}
      {...drop?.handlers}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-[inherit] p-2',
        drop?.over && overClass,
      )}
    >
      <GroundSlide shown={isCurrent} />
      {children}
    </div>
  );
}

/** A place at the top of the bar („Agenten“, „Dateien“ …): a row of the places' tree. */
function NavRow({
  to,
  href = to,
  routerOptions,
  icon,
  count,
  unread,
  onNodes,
  onFiles,
  areas = false,
  children,
}: {
  to: string;
  /** Where a click goes, if not to the place's own address – and what goes with it. */
  href?: string;
  routerOptions?: NavigateOptions;
  icon: BarIcon;
  count?: number;
  /** How much of it is new: said with the name of the folded row. */
  unread?: number | undefined;
  /** With it the row is a place to drop what is dragged in the page. */
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  /** „Bereiche“: its column floats beside the row while an area fills the page. */
  areas?: boolean;
  children: string;
}) {
  const folded = use(Folded);
  return (
    <TreeItem
      id={to}
      href={href}
      routerOptions={routerOptions}
      textValue={children}
      className={barItemClass(folded)}
      row={({ isCurrent }) => (
        <NavRowBody
          icon={icon}
          count={count}
          unread={unread}
          isCurrent={isCurrent}
          onNodes={onNodes}
          onFiles={onFiles}
          areas={areas}
          label={children}
        />
      )}
    />
  );
}

/** A place as the bar lists it: its row (`NavRow`) is made from the same values. */
type BarPlace = Omit<SideBarPlace, 'row'> &
  Pick<ComponentProps<typeof NavRow>, 'unread' | 'areas' | 'onNodes' | 'onFiles'>;

function NavRowBody({
  icon: Icon,
  count,
  unread,
  isCurrent,
  onNodes,
  onFiles,
  areas,
  label,
}: {
  icon: BarIcon;
  count?: number;
  unread?: number | undefined;
  isCurrent: boolean;
  onNodes?: (nodes: readonly CloudNode[]) => void;
  onFiles?: (data: DataTransfer) => void;
  areas: boolean;
  label: string;
}) {
  const drop = useRowDrop({ enabled: !!onNodes, onNodes: onNodes ?? (() => {}), onFiles });
  const folded = use(Folded);
  const floating = useCommunityFloat().on && areas;
  const link = (
    <BarLink
      name={label}
      tip={!floating}
      counted={(count ?? 0) > 0}
      // „Bereiche“'s fills its row, padding and all: the pointer anywhere on it brings the column.
      className={cn(areas && '-m-2 p-2')}
      aria-label={folded ? placeName(label, count, unread) : undefined}
    >
      <Icon className={sideBarIcon} />
      <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{label}</span>
      <TreeCount count={count ?? 0} className={cn(folded && foldedHide)} />
      {/* Where the open row has a number at its end; under the pointer, and where one is, that number. */}
      {folded && count !== undefined && (
        <IconDot
          count={count}
          shown={count > 0}
          open={isCurrent}
          className="left-5.5 bar-over:hidden"
        />
      )}
    </BarLink>
  );
  return (
    <BarRow isCurrent={isCurrent} drop={drop}>
      {areas ? <CommunityFloatCard>{link}</CommunityFloatCard> : link}
    </BarRow>
  );
}

/** A pinned folder: a link to it; a right click lets it go. */
function PinItem({ pin }: { pin: CloudPin }) {
  const ui = useCloud();
  const folded = use(Folded);
  return (
    <TreeItem
      id={pin.id}
      href={routes.cloudFolder(ui.workspace.id, pin.id)}
      textValue={pin.name}
      className={barItemClass(folded, () => ROW_MENU_CLASS)}
      row={({ isCurrent }) => <PinRow pin={pin} isCurrent={isCurrent} />}
    />
  );
}

function PinRow({ pin, isCurrent }: { pin: CloudPin; isCurrent: boolean }) {
  const ui = useCloud();
  const unpin = usePinCloudNode(ui.workspace.id);
  const menu = useRowMenu();
  const target = { parentId: pin.id, name: pin.name };
  const filesInto = useFilesInto();
  const drop = useRowDrop({
    self: pin.id,
    onNodes: (nodes) => ui.moveInto(nodes, target),
    onFiles: (data) => filesInto(data, target),
  });
  const folded = use(Folded);
  return (
    <>
      <BarRow isCurrent={isCurrent} drop={drop} {...menu.captureProps}>
        <BarLink name={pin.name} aria-label={folded ? pin.name : undefined}>
          <FolderIcon
            className={sideBarIcon}
            style={pin.color ? { color: areaColor(pin.color) } : undefined}
          />
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{pin.name}</span>
        </BarLink>
      </BarRow>
      {menu.at && (
        <ActionContextMenu
          label={t('Aktionen für den Ordner {{name}}', { name: pin.name })}
          actions={[
            {
              label: t('Lösen'),
              icon: <PushPinIcon />,
              onSelect: () =>
                unpin.mutate(
                  { id: pin.id, pinned: false },
                  { onError: (error) => ui.notify(error.message, 'danger') },
                ),
            },
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}

/**
 * A mail a colleague is on, under the places. Its menu (right click, long press) pins it to the top
 * of them or lets it go.
 */
function ChatItem({ chat, to }: { chat: MailThreadSummary; to: string }) {
  const folded = use(Folded);
  return (
    <TreeItem
      id={chat.id}
      href={to}
      textValue={mailGroupName(chat)}
      className={barItemClass(folded, (state) =>
        cn(chat.unread > 0 && !state.isCurrent && 'font-semibold text-foreground', ROW_MENU_CLASS),
      )}
      row={({ isCurrent }) => <ChatRow chat={chat} isCurrent={isCurrent} />}
    />
  );
}

function ChatRow({ chat, isCurrent }: { chat: MailThreadSummary; isCurrent: boolean }) {
  const folded = use(Folded);
  const menu = useRowMenu();
  const actions = useChatActions(chat);
  const mark = <ChatSign chat={chat} className={sideBarIcon} />;
  const name = chatName(chat);
  return (
    <>
      <BarRow isCurrent={isCurrent} {...menu.captureProps}>
        <BarLink name={name} aria-label={folded ? name : undefined}>
          {mark}
          <span className={cn('min-w-0 flex-1 truncate', folded && foldedHide)}>{name}</span>
          {chat.pinnedAt && <PinnedMark className={cn(folded && foldedHide)} />}
          <span className={cn('flex', folded && foldedHide)}>
            <Unread count={chat.unread} mentioned={false} />
          </span>
        </BarLink>
      </BarRow>
      {menu.at && (
        <ActionContextMenu
          label={t('Aktionen für „{{name}}“', { name })}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}

/**
 * Cloud's side bar, beside the page (wide, no header; a phone has `PlacesBar`): at its head what the
 * header held – the app (`SideBarHead`), no „Neu“ (the user, 2026-12-22): what is new is made on its
 * own page –, its places, what is pinned, the mails a colleague is on, and at its foot one's
 * profile, the workspace and the settings.
 */
export function CloudSidebar({
  className,
  folded = false,
  onFold,
}: {
  className?: string;
  /** Icons alone (where the bar stands beside the page). */
  folded?: boolean;
  onFold: (folded: boolean) => void;
}) {
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const { pathname } = useLocation();
  const { list, placeShown, placeKept, way, chats } = usePlaces();
  useKeepLastPage(placeKept);
  const filesInto = useFilesInto();
  const { workspace, home } = ui;
  const filesTop = intoTop(home);
  useSideBarMoves(folded);
  // Folding: open till the width has arrived (`useFoldLook`) – the bar glides one choice faster
  // than the movements set (`useGlide`).
  const glide = useGlide();
  const ground = useGroundSlide();
  const look = useFoldLook(folded, glide.ms);
  const chatPath = useChatPath();
  const pinRoute = currentOf(
    (home?.pins ?? []).map((pin) => routes.cloudFolder(workspace.id, pin.id)),
    pathname,
  );
  const chatRoute = currentOf(chats.map(chatPath), pathname);
  // „Schnellwechsel“ and „Anpassen“ (`SideBarMenu`, `SideBarPlaces`): a right click or a finger held
  // anywhere on the bar (the user, 2026-12-22) that no row of it took for its own menu; not while it is on.
  const placesMenu = useRowMenu();
  const [customizing, setCustomizing] = useState<SideBarEditing>(null);
  const customize = (at: SideBarEditing) => {
    setCustomizing(at);
    // Folded to its icons it has no room for the switches: it opens.
    if (at && folded) onFold(false);
  };
  const { profiles, current: profile } = useSideBarProfiles();
  const profileName = customizing && !folded && (
    <SideBarProfileName key={profile.id} editing={customizing} onEditing={customize} />
  );
  // What a row of this bar alone has: where it leads by itself, what may be dropped on it.
  const own: Record<string, Partial<BarPlace>> = {
    areas: { href: way(routes.cloudAreas(workspace.id)).href, areas: true },
    team: { href: way(routes.cloudTeam(workspace.id)).href },
    // Dropped on, it goes to its top, the workspace's own – as what comes in there.
    files: filesTop
      ? {
          onNodes: (nodes) => ui.moveInto(nodes, filesTop),
          onFiles: (data) => filesInto(data, filesTop),
        }
      : {},
  };
  const places: readonly BarPlace[] = list.map((place) => ({ ...place, ...own[place.id] }));
  return (
    <Folded value={look}>
      <nav
        aria-label={t('Workspace')}
        {...(!(customizing && !folded) && placesMenu.groundProps)}
        className={cn(sideBarNav(folded, look), ROW_MENU_CLASS, className)}
        style={{ ...glide.style, ...ground.style }}
      >
        {/* The app, then a free row: the places stay level with the page's rows. In it which
          profile is shown, where there are several – and its name to type under „Anpassen“. */}
        <SideBarHead menu={placesMenu} />
        <div className="h-8 pointer-coarse:h-9 shrink-0">
          {profileName ||
            (profiles.length > 1 && !look && (
              <SidebarGroupLabel>
                <span className="truncate">{profile.name}</span>
              </SidebarGroupLabel>
            ))}
        </div>
        {/* Under its head one list that scrolls as a whole – places, pins, mails, a free row
          between them; no parts of their own to drag or scroll (the user, 2026-12-16). The ground
          of the open one glides through all of it, under the rows (`isolate`). */}
        <SharedElementTransition>
          <div
            className={cn(
              'no-scrollbar isolate flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto',
              look && sideBarFoldedList,
            )}
          >
            <div className="flex shrink-0 flex-col gap-1">
              {/* Right click on the bar › „Anpassen“: which show, in what order (`SideBarPlaces`). */}
              <SideBarPlaces
                selectedRoute={placeShown}
                menu={placesMenu}
                editing={customizing}
                onEditing={customize}
                places={places.map(({ unread, areas, onNodes, onFiles, ...place }) => ({
                  ...place,
                  row: (
                    <NavRow
                      {...way(place.route)}
                      {...{ unread, areas, onNodes, onFiles }}
                      icon={place.icon}
                      count={place.count}
                    >
                      {place.label}
                    </NavRow>
                  ),
                }))}
              />
              {home && home.pins.length > 0 && (
                <>
                  <div
                    className={cn(
                      'flex shrink-0 items-center pointer-coarse:h-9',
                      look && foldedHide,
                    )}
                  >
                    <SidebarGroupLabel>{t('Angepinnt')}</SidebarGroupLabel>
                  </div>
                  {look && (
                    <div className="mx-2 hidden h-8 shrink-0 items-center pointer-coarse:h-9 bar-beside:flex">
                      <div className="flex-1 border-t border-border" />
                    </div>
                  )}
                  <Tree aria-label={t('Angepinnt')} selectedRoute={pinRoute}>
                    {home.pins.map((pin) => (
                      <PinItem key={pin.id} pin={pin} />
                    ))}
                  </Tree>
                </>
              )}
            </div>
            {/* Mails a colleague is on, set apart by a free row; the
              chats with people are „Team“'s, the agents on „Agenten“. */}
            {chatUi && chats.length > 0 && (
              <>
                <div className="h-8 pointer-coarse:h-9 shrink-0" />
                <Tree aria-label={t('Chats')} selectedRoute={chatRoute} className="shrink-0">
                  {chats.map((chat) => (
                    <ChatItem key={chat.id} chat={chat} to={chatPath(chat)} />
                  ))}
                </Tree>
              </>
            )}
          </div>
        </SharedElementTransition>
        {/* On a page without a column of its own the call stands here, the bar unfolded (the user,
            2026-12-22) – in the free row over the foot (its `pt-8`), level with the column's. */}
        {!folded && (
          <CallPlace name="bar" className="relative z-10 -mb-8 px-px pointer-coarse:-mb-9" />
        )}
        {/* At its foot: the workspace, the settings (`SideBarFoot`) – no storage
          (the user, 2026-12-21). */}
        <SideBarFoot folded={folded} onFold={onFold} />
      </nav>
      <SideBarMenu menu={placesMenu} onEditing={customize} />
    </Folded>
  );
}
