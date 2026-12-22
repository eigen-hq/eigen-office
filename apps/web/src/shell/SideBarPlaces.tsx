import { Fragment, useEffect, useId, useRef, type ComponentType, type ReactNode } from 'react';
import {
  keptSideBarPlacesKey,
  keptSideBarPlacesSchema,
  type KeptSideBarPlaces,
  type SideBarApp,
} from '@slider/shared';
import { useKept } from '@/lib/api';
import { WipePart } from '@/components/motion';
import { Tree } from '@/components/ui/tree';
import {
  GridList,
  GridListDragHandle,
  GridListDropIndicator,
  GridListItem,
} from '@/components/ui/grid-list';
import { useDragAndDrop } from 'react-aria-components';
import { cn } from '@/lib/utils';
import type { useRowMenu } from '@/hooks/use-row-menu';
import { pageRowClass } from '@/lib/page-row';
import { useSideBarFolded } from './SideBar';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Field, FieldLabel } from '@/components/ui/field';
import { ActionContextMenu } from '@/components/action-menu';
import { SlidersHorizontalIcon } from '@phosphor-icons/react';

/** One of the places at the top of a side bar – „Post“, „Entwürfe“ … */
/** A row's icon in the bar: Tabler's. */
export type BarIcon = ComponentType<{ className?: string }>;

interface SideBarPlace {
  /** Kept with the account – never renamed. */
  id: string;
  label: string;
  icon: BarIcon;
  /** Its row as the bar shows it: a `TreeItem` (the kit's tree). */
  row: ReactNode;
  /** Shown until one says otherwise; `false`: offered under „Anpassen“, off. */
  shown?: boolean;
  /** Here at all (one's own files, Sender beside Cloud …); `false`: neither shown nor offered. */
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
    ordered.splice(at, 0, { place, shown: place.shown !== false });
  });
  return ordered.filter((each) => each.place.available !== false);
}

const NOTHING_KEPT: KeptSideBarPlaces = [];

/**
 * The places at the top of Sender's and Cloud's side bar, as one wants them (the user,
 * 2026-11-30): a right click anywhere on the bar (the user, 2026-12-22; `CloudSidebar` holds the
 * menu) › „Anpassen“ lists them all where they stand, each with its switch and a handle to move it
 * (dragged, or ↑ ↓ on the handle); „Fertig“ or Esc ends it.
 * Kept with the account (`/me/kept`), each app its own; nothing kept: the app's own order, every
 * place on but those it offers off („Kontakte“).
 */
export function SideBarPlaces({
  app,
  places,
  selectedRoute,
  menu,
  editing,
  onEditing,
  className,
}: {
  app: SideBarApp;
  places: readonly SideBarPlace[];
  /** The row of the page one is on (its `href`), if one of them. */
  selectedRoute: string | null;
  /** The bar's menu with „Anpassen“: here by long press and Shift+F10 too, as a chat's row. */
  menu: ReturnType<typeof useRowMenu>;
  /** „Anpassen“ is on – folded, the bar has no room for it. */
  editing: boolean;
  onEditing: (editing: boolean) => void;
  className?: string;
}) {
  const switchId = useId();
  const folded = useSideBarFolded();
  const [kept, keep] = useKept(
    keptSideBarPlacesKey(app),
    `slider.sideBarPlaces.${app}`,
    (value) => keptSideBarPlacesSchema.parse(value),
    NOTHING_KEPT,
  );
  const customizing = editing && !folded;
  const listRef = useRef<HTMLDivElement>(null);
  // „Anpassen“: the keys go to its first handle, so ↑ ↓ and Esc work at once – a frame later, as
  // React Aria's list has its rows only after its first render.
  useEffect(() => {
    if (!customizing) return;
    const frame = requestAnimationFrame(() => listRef.current?.querySelector('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [customizing]);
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
    if (from < 0 || to < 0 || to >= ids.length || from === to) return ids;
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

  if (customizing) {
    return (
      <WipePart>
        <div
          className={cn('flex flex-col gap-1', className)}
          // On its way down: a row's button keeps Esc to itself.
          onKeyDownCapture={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              onEditing(false);
            }
          }}
        >
          <GridList
            ref={listRef}
            aria-label="Orte anpassen"
            items={ordered.map(({ place, shown }) => ({ id: place.id, place, shown }))}
            dragAndDropHooks={dragAndDropHooks}
            // Tab steps from a handle to its switch and on, as it did.
            keyboardNavigationBehavior="tab"
            className="flex flex-col gap-1"
          >
            {({ place, shown }) => (
              <GridListItem
                id={place.id}
                textValue={place.label}
                className={cn(pageRowClass, 'flex shrink-0 gap-1')}
              >
                <GridListDragHandle
                  label={`${place.label} verschieben`}
                  // ↑ ↓ on the handle move it a step at once (not the list's focus); every other
                  // key goes on.
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    event.stopPropagation();
                    move(place.id, event.key === 'ArrowUp' ? -1 : 1);
                  }}
                />
                <Field orientation="horizontal" className="min-w-0 flex-1">
                  <place.icon className="size-4 shrink-0 text-muted-foreground" />
                  <FieldLabel htmlFor={`${switchId}-${place.id}`}>{place.label}</FieldLabel>
                  <Switch
                    id={`${switchId}-${place.id}`}
                    size="sm"
                    isSelected={shown}
                    onChange={(on) => toggle(place.id, on)}
                  />
                </Field>
              </GridListItem>
            )}
          </GridList>
          <div className="mt-1 flex items-center justify-between gap-2 px-1">
            <Button
              variant="ghost"
              size="xs"
              onPress={() => keep(() => [])}
              isDisabled={kept.length === 0}
            >
              Zurücksetzen
            </Button>
            <Button variant="secondary" size="xs" onPress={() => onEditing(false)}>
              Fertig
            </Button>
          </div>
        </div>
      </WipePart>
    );
  }

  const shown = ordered.filter((each) => each.shown);
  return (
    <>
      <div className={cn('flex flex-col gap-1', className)} {...menu.captureProps}>
        {/* Their rows (`TreeItem`s) in the kit's tree – one Tab stop, the arrows between them. */}
        {shown.length > 0 && (
          // Each app its own tree: one kept across them showed the last app's rows a moment longer,
          // its picked one too, and the turning bar's box (`WipePick`) went there first.
          <Tree key={app} aria-label="Orte" selectedRoute={selectedRoute}>
            {shown.map((each) => (
              // Keyed by the app too: a row's id is its route, which moves with the app (Cloud's
              // /dateien/mail, Sender's /nachrichten/mail) – React Aria refuses an item a new id.
              <Fragment key={`${app}:${each.place.id}`}>{each.place.row}</Fragment>
            ))}
          </Tree>
        )}
        {/* All switched off: something stays to bring them back. */}
        {shown.length === 0 && !folded && (
          <WipePart>
            <Button variant="ghost" size="xs" onPress={() => onEditing(true)}>
              <SlidersHorizontalIcon data-icon="inline-start" />
              Orte anpassen
            </Button>
          </WipePart>
        )}
      </div>
      {menu.at && (
        <ActionContextMenu
          label="Orte der Seitenleiste"
          actions={[
            {
              label: 'Anpassen …',
              icon: <SlidersHorizontalIcon />,
              onSelect: () => onEditing(true),
            },
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}
