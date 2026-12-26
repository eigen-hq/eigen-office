import { useEffect, useEffectEvent, useRef, type Ref } from 'react';
import { useLocation } from 'react-router';
import {
  CaretLeftIcon,
  ChatsCircleIcon,
  ListChecksIcon,
  ListIcon,
  MailboxIcon,
  PersonSimpleTaiChiIcon,
  UserIcon,
  UsersFourIcon,
} from '@phosphor-icons/react';
import { IconDot } from '@/components/icon-dot';
import { useBarFold } from '@/components/motion';
import {
  BottomNav,
  BottomNavAction,
  BottomNavCard,
  BottomNavItem,
} from '@/components/ui/bottom-nav';
import { useChatOrNull } from '@/features/chat';
import { AccountPanel, WorkspacePanel } from '@/features/workspaces';
import { useFoldOnScroll } from '@/hooks/use-fold-on-scroll';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { pressedBack, pressedTab } from '@/lib/next-move';
import { PHONE_QUERY } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { useSettingsPanel } from '@/lib/settings-panel';
import { cn } from '@/lib/utils';
import { PreferencesPanel } from '@/shell/PreferencesPanel';
import { useCloud } from '../hooks/useCloud';
import { useKeepLastPage } from '../hooks/useLastPages';
import { usePlaces } from '../hooks/usePlaces';
import { CloudSidebar } from './CloudSidebar';

/** The side bar's places that stand in the bar itself, by their ids there. */
const IN_BAR = ['areas', 'team', 'todos', 'mail', 'agents'];

/**
 * A phone's bar at the lower edge, under the thumb, on every page of Cloud, which has no
 * header there (the user, 2026-12-23): Mail, Team, Aufgaben, Agenten, Bereiche – each opens where one
 * was last in it, the open one at its start, as the side bar's rows. The bar held, wherever on it,
 * brings a card with all the other places, looking as the bar itself in several rows, out of the
 * page's search over it (`BottomNavCard`), and „Profil“
 * (there alone; the user, 2026-12-26): the account's sheet, from it the settings and the workspace's. The count is only what
 * is new: Team's unread. Over it floats the page's search, where it has one (`fieldRef`,
 * `useBarField`; the user, 2026-12-24). A page chosen, both take one row (`useFoldOnScroll`): the
 * bar a circle with the open place's icon, which brings it back – on a page deeper than a place a
 * button back (`back`; the user, 2026-12-25) –, the search beside it – or, on a page
 * without it there, what one does on that page (`actionsRef`).
 */
export function PlacesBar({
  fieldRef,
  actionsRef,
  back,
}: {
  fieldRef: Ref<HTMLDivElement>;
  /** Where the page's actions stand, seen while the bar is folded (`useBarActions`). */
  actionsRef: Ref<HTMLDivElement>;
  /** Where the page leads back to (`useBarBack`); `null`: it is a place itself. */
  back: string | null;
}) {
  const { workspace } = useCloud();
  const chatUi = useChatOrNull();
  const { placeShown, deeper, placeKept, way, team } = usePlaces();
  useKeepLastPage(placeKept);
  // Held anywhere, the bar brings the other places – as a row held brings its menu.
  const others = useRowMenu({ lift: false });
  const account = useSettingsPanel('account');
  const workspaces = useSettingsPanel('workspace');
  const preferences = useSettingsPanel('preferences');
  // Typing, the page has the room over the keyboard to itself.
  const typing = useScreenKeyboard();
  const { pathname, key } = useLocation();
  const more = others.at !== null;
  const { folded: folds, fold, unfold } = useFoldOnScroll(pathname, deeper, more);
  const over = useRef<HTMLDivElement>(null);
  // A place chosen there, also the open one: the card has done its work.
  const chosen = useEffectEvent(others.close);
  useEffect(() => chosen(), [key]);
  // Wider than a phone the page keeps search and actions in its head: nothing to make room for.
  const folded = useMediaQuery(PHONE_QUERY) && folds;
  const move = useBarFold();
  const places = [
    ...(chatUi
      ? [
          { to: routes.cloudMail(workspace.id), label: 'Mail', icon: <MailboxIcon /> },
          {
            to: routes.cloudTeam(workspace.id),
            label: 'Team',
            icon: <ChatsCircleIcon />,
            count: team.unread,
          },
        ]
      : []),
    { to: routes.cloudTodos(workspace.id), label: 'Aufgaben', icon: <ListChecksIcon /> },
    {
      to: routes.cloudAgents(workspace.id),
      label: 'Agenten',
      icon: <PersonSimpleTaiChiIcon />,
    },
    { to: routes.cloudAreas(workspace.id), label: 'Bereiche', icon: <UsersFourIcon /> },
  ];
  return (
    <>
      <BottomNav
        aria-label="Orte"
        fieldRef={fieldRef}
        actionsRef={actionsRef}
        overRef={over}
        covered={more}
        fieldOnly={typing}
        folded={folded}
        onUnfold={unfold}
        unfoldLabel="Orte zeigen"
        // On a page that is none of its places the circle has no icon of its own.
        foldedIcon={places.some(({ to }) => to === placeShown) ? null : <ListIcon />}
        foldedLink={
          back === null
            ? undefined
            : { href: back, onPress: pressedBack, label: 'Zurück', icon: <CaretLeftIcon /> }
        }
        moveStyle={move.style}
        className={ROW_MENU_CLASS}
        {...others.captureProps}
      >
        {places.map(({ to, label, icon, count }) => {
          const { href, routerOptions } = way(to);
          return (
            <BottomNavItem
              key={to}
              href={href}
              routerOptions={routerOptions}
              onPress={() => {
                pressedTab();
                // The open one too, at its start already.
                fold();
              }}
              icon={icon}
              aria-label={count ? `${label}, ${count} ungelesen` : undefined}
              mark={
                count !== undefined ? (
                  <IconDot
                    shown={count > 0}
                    className={cn(
                      '-top-0.5 left-9',
                      to === placeShown ? 'ring-primary' : 'ring-popover',
                    )}
                  />
                ) : undefined
              }
              isCurrent={to === placeShown}
            >
              {label}
            </BottomNavItem>
          );
        })}
      </BottomNav>
      <BottomNavCard
        aria-label="Weitere Orte"
        overRef={over}
        isOpen={more}
        onOpenChange={(open) => !open && others.close()}
      >
        <div onClickCapture={pressedTab} className="flex min-h-0 flex-col p-1">
          <CloudSidebar
            className="min-h-0 w-full"
            without={IN_BAR}
            onFold={() => {}}
            dockEnd={
              <BottomNavAction
                icon={<UserIcon />}
                onPress={() => {
                  others.close();
                  account.button.onPress();
                }}
                className="text-muted-foreground"
              >
                Profil
              </BottomNavAction>
            }
          />
        </div>
      </BottomNavCard>
      <AccountPanel {...account.panel} />
      <WorkspacePanel {...workspaces.panel} />
      <PreferencesPanel {...preferences.panel} />
    </>
  );
}
