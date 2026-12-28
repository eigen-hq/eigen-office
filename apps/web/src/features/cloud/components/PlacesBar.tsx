import type { Ref } from 'react';
import { useLocation } from 'react-router';
import { CaretLeftIcon, GearSixIcon, ListIcon } from '@phosphor-icons/react';
import { IconDot } from '@/components/icon-dot';
import { useBarFold } from '@/components/motion';
import { BottomNav, BottomNavItem } from '@/components/ui/bottom-nav';
import { useFoldOnScroll } from '@/hooks/use-fold-on-scroll';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { pressedBack, pressedTab } from '@/lib/next-move';
import { PHONE_QUERY } from '@/lib/path-end';
import { useSettingsPanel } from '@/lib/settings-panel';
import { PreferencesPanel } from '@/shell/PreferencesPanel';
import { arrangePlaces, useSideBarProfiles } from '@/shell/useSideBarProfiles';
import { useKeepLastPage } from '../hooks/useLastPages';
import { placeName, usePlaces } from '../hooks/usePlaces';
import { t } from '@/lib/i18n';

/** The places the bar begins with, whatever one's side bar has first. */
const FIRST = ['mail', 'team', 'todos', 'agents', 'areas'];

/**
 * A phone's bar at the lower edge, under the thumb, on every page of Cloud, which has no
 * header there (the user, 2026-12-23): Mail, Team, Aufgaben, Agenten, Bereiche – each opens where one
 * was last in it, the open one at its start, as the side bar's rows. Swiped sideways the bar shows
 * all the other places (the user, 2026-12-26; before: a sheet, the bar held) – those one's side bar
 * has on, in its order – and last „Einstellungen“ (the user, 2026-12-27; before: „Profil“, now its first
 * tab), as the side bar's gear, the workspace a tab in it. A dot says where something waits, on the open place its number, as in the side bar folded to its icons (the user, 2026-12-27; before: only for Team's unread and „Entwürfe“). Over it floats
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
  const preferences = useSettingsPanel();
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
        aria-label={t('Orte')}
        fieldRef={fieldRef}
        overRef={overRef}
        actionsRef={actionsRef}
        fieldOnly={typing}
        folded={folded}
        onUnfold={unfold}
        unfoldLabel={t('Orte zeigen')}
        // On a page that is none of its places the circle has no icon of its own.
        foldedIcon={places.some(({ route }) => route === placeShown) ? null : <ListIcon />}
        foldedLink={
          back === null
            ? undefined
            : { href: back, onPress: pressedBack, label: t('Zurück'), icon: <CaretLeftIcon /> }
        }
        moveStyle={move.style}
      >
        {places.map(({ id, route, label: name, icon: Icon, count, unread }) => {
          const { href, routerOptions } = way(route);
          const isCurrent = route === placeShown;
          const label = id === 'mail' ? t('Mail') : name;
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
              aria-label={placeName(label, count, unread)}
              mark={
                count !== undefined ? (
                  <IconDot
                    count={count}
                    shown={count > 0}
                    open={isCurrent}
                    className="-top-0.5 left-9"
                  />
                ) : undefined
              }
              isCurrent={isCurrent}
            >
              {label}
            </BottomNavItem>
          );
        })}
        <BottomNavItem icon={<GearSixIcon />} onPress={preferences.button.onPress}>
          {t('Einstellungen')}
        </BottomNavItem>
      </BottomNav>
      <PreferencesPanel {...preferences.panel} />
    </>
  );
}
