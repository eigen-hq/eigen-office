import type { Ref } from 'react';
import { useLocation } from 'react-router';
import { CaretLeftIcon, ListIcon, UserIcon } from '@phosphor-icons/react';
import { IconDot } from '@/components/icon-dot';
import { useBarFold } from '@/components/motion';
import { BottomNav, BottomNavItem } from '@/components/ui/bottom-nav';
import { AccountPanel, WorkspacePanel } from '@/features/workspaces';
import { useFoldOnScroll } from '@/hooks/use-fold-on-scroll';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { pressedBack, pressedTab } from '@/lib/next-move';
import { PHONE_QUERY } from '@/lib/path-end';
import { useSettingsPanel } from '@/lib/settings-panel';
import { cn } from '@/lib/utils';
import { PreferencesPanel } from '@/shell/PreferencesPanel';
import { arrangePlaces, useSideBarProfiles } from '@/shell/useSideBarProfiles';
import { useKeepLastPage } from '../hooks/useLastPages';
import { usePlaces } from '../hooks/usePlaces';

/** The places the bar begins with, whatever one's side bar has first. */
const FIRST = ['mail', 'team', 'todos', 'agents', 'areas'];

/**
 * A phone's bar at the lower edge, under the thumb, on every page of Cloud, which has no
 * header there (the user, 2026-12-23): Mail, Team, Aufgaben, Agenten, Bereiche – each opens where one
 * was last in it, the open one at its start, as the side bar's rows. Swiped sideways the bar shows
 * all the other places (the user, 2026-12-26; before: a sheet, the bar held) – those one's side bar
 * has on, in its order – and last „Profil“, here alone: the account's sheet, from it the settings and
 * the workspace's. A dot says what is new or not sent yet: Team's unread, „Entwürfe“. Over it floats
 * the page's search, where it has one (`fieldRef`, `useBarField`; the user, 2026-12-24). A page chosen, both take one row (`useFoldOnScroll`): the
 * bar a circle with the open place's icon, which brings it back – on a page deeper than a place a
 * button back (`back`; the user, 2026-12-25) –, the search beside it – or, on a page
 * without it there, what one does on that page (`actionsRef`).
 */
export function PlacesBar({
  fieldRef,
  overRef,
  actionsRef,
  back,
}: {
  fieldRef: Ref<HTMLDivElement>;
  /** The search that stays over the bar folded (`useBarOver`). */
  overRef: Ref<HTMLDivElement>;
  /** Where the page's actions stand, seen while the bar is folded (`useBarActions`). */
  actionsRef: Ref<HTMLDivElement>;
  /** Where the page leads back to (`useBarBack`); `null`: it is a place itself. */
  back: string | null;
}) {
  const { list, placeShown, deeper, placeKept, way } = usePlaces();
  const kept = useSideBarProfiles().current.places;
  useKeepLastPage(placeKept);
  const account = useSettingsPanel('account');
  const workspaces = useSettingsPanel('workspace');
  const preferences = useSettingsPanel('preferences');
  // Typing, the page has the room over the keyboard to itself.
  const typing = useScreenKeyboard();
  const { folded: folds, fold, unfold } = useFoldOnScroll(useLocation().pathname, deeper);
  // Wider than a phone the page keeps search and actions in its head: nothing to make room for.
  const folded = useMediaQuery(PHONE_QUERY) && folds;
  const move = useBarFold();
  const places = [
    ...FIRST.flatMap((id) => list.filter((each) => each.id === id && each.available !== false)),
    ...arrangePlaces(list, kept).flatMap(({ place, shown }) =>
      shown && !FIRST.includes(place.id) ? place : [],
    ),
  ];
  return (
    <>
      <BottomNav
        aria-label="Orte"
        fieldRef={fieldRef}
        overRef={overRef}
        actionsRef={actionsRef}
        fieldOnly={typing}
        folded={folded}
        onUnfold={unfold}
        unfoldLabel="Orte zeigen"
        // On a page that is none of its places the circle has no icon of its own.
        foldedIcon={places.some(({ route }) => route === placeShown) ? null : <ListIcon />}
        foldedLink={
          back === null
            ? undefined
            : { href: back, onPress: pressedBack, label: 'Zurück', icon: <CaretLeftIcon /> }
        }
        moveStyle={move.style}
      >
        {places.map(({ id, route, label: name, icon: Icon, count: all }) => {
          const { href, routerOptions } = way(route);
          const isCurrent = route === placeShown;
          const label = id === 'mail' ? 'Mail' : name;
          // How many mails or to-dos lie there is nothing new.
          const count = id === 'team' || id === 'drafts' ? all : undefined;
          return (
            <BottomNavItem
              key={id}
              href={href}
              routerOptions={routerOptions}
              onPress={() => {
                pressedTab();
                // The open one too, at its start already.
                fold();
              }}
              icon={<Icon />}
              aria-label={
                count ? `${label}, ${count}${id === 'team' ? ' ungelesen' : ''}` : undefined
              }
              mark={
                count !== undefined ? (
                  <IconDot
                    shown={count > 0}
                    className={cn('-top-0.5 left-9', isCurrent ? 'ring-primary' : 'ring-popover')}
                  />
                ) : undefined
              }
              isCurrent={isCurrent}
            >
              {label}
            </BottomNavItem>
          );
        })}
        <BottomNavItem icon={<UserIcon />} onPress={account.button.onPress}>
          Profil
        </BottomNavItem>
      </BottomNav>
      <AccountPanel {...account.panel} />
      <WorkspacePanel {...workspaces.panel} />
      <PreferencesPanel {...preferences.panel} />
    </>
  );
}
