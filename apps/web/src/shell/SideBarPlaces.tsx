import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { KeptSideBarPlaces } from '@slider/shared';
import { Fold, GroundSlide, MovingGridListItem, useGlideOpen } from '@/components/motion';
import { BottomNavRows } from '@/components/ui/bottom-nav';
import { Tree, TreeCount } from '@/components/ui/tree';
import { GridList, GridListDragHandle, GridListDropIndicator } from '@/components/ui/grid-list';
import { useDragAndDrop } from 'react-aria-components';
import { cn } from '@/lib/utils';
import type { useRowMenu } from '@/hooks/use-row-menu';
import { sideBarIcon, sideBarRow, useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { FieldLabel } from '@/components/ui/field';
import type { SideBarEditing } from './SideBarProfiles';
import { useSideBarProfiles } from './useSideBarProfiles';
import { SlidersHorizontalIcon } from '@phosphor-icons/react';

/** A row's icon in the bar: Phosphor's, or one of ours (`TodayIcon`). */
export type BarIcon = ComponentType<{ className?: string }>;

/** One of the places at the top of a side bar – „Post“, „Entwürfe“ … */
export interface SideBarPlace {
  /** Kept with the account – never renamed. */
  id: string;
  label: string;
  icon: BarIcon;
  /** Where its row goes – the one of `selectedRoute` keeps its ground under „Anpassen“. */
  route: string;
  /** Its row's address, where that is another: the tree lights the row by it. */
  href?: string | undefined;
  /** Its row's count, kept under „Anpassen“ too – what glides in moves it aside. */
  count?: number | undefined;
  /** Its row as the bar shows it: a `TreeItem` (the kit's tree). */
  row: ReactNode;
  /** The same as a phone's bar shows it: a `BottomNavItem` (`dockEnd`). */
  tile?: ReactNode;
  /** Here at all (one's own files …); `false`: neither shown nor offered. */
  available?: boolean;
}

/** The places in one's order with whether each shows: kept first, then new ones as the app has them. */
function arrange(places: readonly SideBarPlace[], kept: KeptSideBarPlaces) {
  const known = new Map(places.map((place) => [place.id, place]));
  const keptIds = new Set(kept.map((each) => each.id));
  const ordered = kept
    .filter((each) => known.has(each.id))
    .map((each) => ({ place: known.get(each.id)!, shown: each.shown }));
  // One the app added since: where it stands in the app's own order, after the one before it.
  places.forEach((place, index) => {
    if (keptIds.has(place.id)) return;
    const before = places
      .slice(0, index)
      .reverse()
      .find((each) => ordered.some((one) => one.place.id === each.id));
    const at = before ? ordered.findIndex((one) => one.place.id === before.id) + 1 : 0;
    ordered.splice(at, 0, { place, shown: true });
  });
  return ordered.filter((each) => each.place.available !== false);
}

/** The switch (24px), the gap its press area reaches over (12px), the handle (32px) at a row's end. */
const CONTROLS_WIDTH = 68;

/**
 * The places at the top of Cloud's side bar, as one wants them (the user,
 * 2026-11-30): a right click anywhere on the bar (the user, 2026-12-22; `CloudSidebar` holds the
 * menu, `SideBarMenu`) › „Anpassen“ leaves the rows as they are and adds at their end a switch and a handle to move
 * them (dragged, or ↑ ↓ on the handle), gliding in from the right; those off unfold among them.
 * „Fertig“ or Esc ends it, the same way back (the user, 2026-12-22).
 * Those of the profile shown (`useSideBarProfiles`), nothing kept: the app's own order, every place on.
 */
export function SideBarPlaces({
  places,
  selectedRoute,
  menu,
  editing,
  onEditing,
  dockEnd,
  className,
}: {
  places: readonly SideBarPlace[];
  /** The row of the page one is on (its `href`), if one of them. */
  selectedRoute: string | null;
  /** The bar's menu with „Anpassen“: here by long press and Shift+F10 too, as a chat's row. */
  menu: ReturnType<typeof useRowMenu>;
  /** „Anpassen“ is on – folded, the bar has no room for it. */
  editing: SideBarEditing;
  onEditing: (editing: SideBarEditing) => void;
  /**
   * In the card over a phone's bar: the places look as its bar, in several rows (`tile`), with this one last –
   * no place of the side bar, so not under „Anpassen“.
   */
  dockEnd?: ReactNode;
  className?: string;
}) {
  const switchId = useId();
  const folded = useSideBarFolded();
  const { current: profile, keepPlaces: keep } = useSideBarProfiles();
  const kept = profile.places;
  const customizing = editing !== null && !folded;
  const controls = useGlideOpen(customizing, CONTROLS_WIDTH);
  // „Anpassen“'s list stays till what it added has gone (`Fold`'s `onClosed`), then the bar's own
  // rows stand in its place, each where it was. Folded there is nothing to wait for.
  const [there, setThere] = useState(customizing);
  if (customizing && !there) setThere(true);
  if (folded && there) setThere(false);
  const listRef = useRef<HTMLDivElement>(null);
  // „Anpassen“: the keys go to its first handle, so ↑ ↓ and Esc work at once – a frame later, as
  // React Aria's list has its rows only after its first render. „Umbenennen“: to the name instead.
  const atPlaces = customizing && editing === 'places';
  useEffect(() => {
    if (!atPlaces) return;
    const frame = requestAnimationFrame(() => listRef.current?.querySelector('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [atPlaces]);
  const ordered = arrange(places, kept);

  type Entry = { id: string; shown: boolean };
  /**
   * Changes the places here now, on what is kept by then – not on this render's copy, which a
   * click right after another has not seen yet. Those not here (`available: false`) stay after.
   */
  const change = (edit: (here: Entry[]) => Entry[]) =>
    keep((current) => {
      const all = arrange(
        places.map((place) => ({ ...place, available: true })),
        current,
      ).map((each) => ({ id: each.place.id, shown: each.shown }));
      const here = new Set(ordered.map((each) => each.place.id));
      return [
        ...edit(all.filter((each) => here.has(each.id))),
        ...all.filter((each) => !here.has(each.id)),
      ];
    });
  const toggle = (id: string, shown: boolean) =>
    change((list) => list.map((each) => (each.id === id ? { ...each, shown } : each)));
  const moved = (ids: string[], id: string, to: number) => {
    const from = ids.indexOf(id);
    if (to < 0 || to >= ids.length) return ids;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    return next;
  };
  /** The list in `ids`' order (ids it lacks keep their place after). */
  const inOrder = (list: Entry[], ids: string[]) => [
    ...ids.flatMap((id) => list.filter((each) => each.id === id)),
    ...list.filter((each) => !ids.includes(each.id)),
  ];
  // Dragged to its place (React Aria's drag and drop: the handle, or Enter on it and the arrows).
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ 'text/plain': String(key) })),
    onReorder: ({ keys, target }) =>
      change((list) => {
        const ids = list.map((each) => each.id).filter((id) => !keys.has(id));
        const at = ids.indexOf(String(target.key)) + (target.dropPosition === 'after' ? 1 : 0);
        ids.splice(Math.max(at, 0), 0, ...[...keys].map(String));
        return inOrder(list, ids);
      }),
    renderDropIndicator: (target) => <GridListDropIndicator target={target} />,
  });
  const move = (id: string, by: number) =>
    change((list) => {
      const ids = list.map((each) => each.id);
      return inOrder(list, moved(ids, id, ids.indexOf(id) + by));
    });

  if (there) {
    return (
      <div className={cn('shrink-0 overflow-x-clip', dockEnd && 'p-3')}>
        <div
          inert={!customizing}
          className={cn('flex flex-col gap-1', className)}
          // On its way down: a row's button keeps Esc to itself.
          onKeyDownCapture={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              onEditing(null);
            }
          }}
        >
          <GridList
            ref={listRef}
            aria-label="Orte anpassen"
            items={ordered.map(({ place, shown }) => ({ id: place.id, place, shown }))}
            // What a row draws from beside its item: React Aria keeps its rows otherwise.
            dependencies={[customizing, selectedRoute, controls.className]}
            dragAndDropHooks={dragAndDropHooks}
            // Tab steps from a switch to its handle and on.
            keyboardNavigationBehavior="tab"
            className="flex flex-col gap-1"
          >
            {({ place, shown }) => {
              const current = place.route === selectedRoute;
              return (
                <MovingGridListItem
                  id={place.id}
                  textValue={place.label}
                  // Those off unfold among the others, and fold away again.
                  appear={!shown}
                  leave={!customizing && !shown}
                  slide={false}
                  className={cn(
                    sideBarRow({ isActive: current }),
                    'relative gap-0 p-0',
                    // On the ink the handle takes its own colour (`theme-invert` below).
                    current && '[&_svg]:text-current',
                  )}
                >
                  <GroundSlide shown={current} />
                  <div className="relative flex min-w-0 flex-1 items-center gap-2 self-stretch p-2">
                    <place.icon className={cn(sideBarIcon, current && 'text-current')} />
                    <FieldLabel
                      htmlFor={`${switchId}-${place.id}`}
                      className={cn('min-w-0 flex-1', !current && 'font-normal')}
                    >
                      <span className="truncate text-sm">{place.label}</span>
                    </FieldLabel>
                    <TreeCount count={place.count ?? 0} />
                  </div>
                  <div
                    style={controls.style}
                    className={cn(
                      'flex items-center gap-3',
                      controls.className,
                      !customizing && 'overflow-x-clip',
                      current && 'theme-invert',
                    )}
                  >
                    <Switch
                      id={`${switchId}-${place.id}`}
                      size="sm"
                      isSelected={shown}
                      onChange={(on) => toggle(place.id, on)}
                    />
                    <GridListDragHandle
                      label={`${place.label} verschieben`}
                      // Its ring inside: the row cuts one drawn around it.
                      className="ring-inset"
                      // ↑ ↓ on the handle move it a step at once (not the list's focus); every other
                      // key goes on.
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                        event.preventDefault();
                        event.stopPropagation();
                        move(place.id, event.key === 'ArrowUp' ? -1 : 1);
                      }}
                    />
                  </div>
                </MovingGridListItem>
              );
            }}
          </GridList>
          <Fold open={customizing} appear onClosed={() => setThere(false)}>
            <div className="flex h-8 pointer-coarse:h-9 items-center justify-between gap-2 px-1">
              <Button
                variant="ghost"
                size="xs"
                onPress={() => keep(() => [])}
                isDisabled={kept.length === 0}
              >
                Zurücksetzen
              </Button>
              <Button variant="secondary" size="xs" onPress={() => onEditing(null)}>
                Fertig
              </Button>
            </div>
          </Fold>
        </div>
      </div>
    );
  }

  const shown = ordered.filter((each) => each.shown);
  const current = shown.find((each) => each.place.route === selectedRoute);
  return (
    <div className={cn('flex flex-col gap-1', className)} {...menu.captureProps}>
      {/* Their rows (`TreeItem`s) in the kit's tree – one Tab stop, the arrows between them. */}
      {dockEnd && (
        <BottomNavRows aria-label="Orte">
          {shown.map((each) => (
            <Fragment key={each.place.id}>{each.place.tile}</Fragment>
          ))}
          {dockEnd}
        </BottomNavRows>
      )}
      {!dockEnd && shown.length > 0 && (
        <Tree aria-label="Orte" selectedRoute={current?.place.href ?? selectedRoute}>
          {shown.map((each) => (
            <Fragment key={each.place.id}>{each.place.row}</Fragment>
          ))}
        </Tree>
      )}
      {/* All switched off: something stays to bring them back. */}
      {shown.length === 0 && !folded && (
        <div className="shrink-0 overflow-x-clip">
          <Button variant="ghost" size="xs" onPress={() => onEditing('places')}>
            <SlidersHorizontalIcon data-icon="inline-start" />
            Orte anpassen
          </Button>
        </div>
      )}
    </div>
  );
}
