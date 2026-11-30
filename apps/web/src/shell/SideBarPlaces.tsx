import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  keptSideBarPlacesKey,
  keptSideBarPlacesSchema,
  type KeptSideBarPlaces,
  type SideBarApp,
} from '@slider/shared';
import { useKept } from '@/lib/api';
import { Button, cn, ContextMenu, IconButton, Toggle, useRowMenu, type IconName } from '@/ui';
import { useSideBarFolded } from './SideBar';

/** One of the places at the top of a side bar – „Post“, „Entwürfe“ … */
export interface SideBarPlace {
  /** Kept with the account – never renamed. */
  id: string;
  label: string;
  icon: IconName;
  /** Its row as the bar shows it. */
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
 * 2026-11-30): a right click on one › „Anpassen“ lists them all where they stand, each with its
 * switch and a handle to move it (dragged, or ↑ ↓ on the handle); „Fertig“ or Esc ends it.
 * Kept with the account (`/me/kept`), each app its own; nothing kept: the app's own order, every
 * place on but those it offers off („Kontakte“).
 */
export function SideBarPlaces({
  app,
  places,
  className,
}: {
  app: SideBarApp;
  places: readonly SideBarPlace[];
  className?: string;
}) {
  const folded = useSideBarFolded();
  const [kept, keep] = useKept(
    keptSideBarPlacesKey(app),
    `slider.sideBarPlaces.${app}`,
    (value) => keptSideBarPlacesSchema.parse(value),
    NOTHING_KEPT,
  );
  // Right click, long press, Shift+F10 – as a chat's row in Sender.
  const menu = useRowMenu();
  const [editing, setEditing] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  // „Anpassen“: the keys go to its first handle, so ↑ ↓ and Esc work at once.
  useEffect(() => {
    if (editing) listRef.current?.querySelector('button')?.focus();
  }, [editing]);
  // While dragging, the order moves here alone; letting go keeps it.
  const [dragging, setDragging] = useState<{ id: string; order: string[] } | null>(null);
  const ordered = arrange(places, kept);
  const arranged = dragging
    ? dragging.order.map((id) => ordered.find((each) => each.place.id === id)!).filter(Boolean)
    : ordered;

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
  const move = (id: string, by: number) =>
    change((list) => {
      const ids = list.map((each) => each.id);
      return inOrder(list, moved(ids, id, ids.indexOf(id) + by));
    });

  if (editing && !folded) {
    return (
      <div
        className={cn('flex flex-col gap-0.5', className)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setEditing(false);
          }
        }}
      >
        <ul ref={listRef} aria-label="Orte anpassen" className="flex flex-col gap-0.5">
          {arranged.map(({ place, shown }, index) => (
            <li
              key={place.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                // Firefox starts no drag without data; Cloud's drops look for files and nodes only.
                event.dataTransfer.setData('text/plain', place.label);
                setDragging({ id: place.id, order: ordered.map((each) => each.place.id) });
              }}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                if (dragging.id !== place.id)
                  setDragging({ ...dragging, order: moved(dragging.order, dragging.id, index) });
              }}
              onDrop={(event) => event.preventDefault()}
              onDragEnd={() => {
                if (!dragging) return;
                const order = dragging.order;
                change((list) => inOrder(list, order));
                setDragging(null);
              }}
              className={cn(
                'flex h-[34px] shrink-0 items-center gap-1 rounded-chip pr-2 text-sm',
                dragging?.id === place.id ? 'bg-selected' : 'hover:bg-hover',
              )}
            >
              <IconButton
                icon="dragIndicator"
                label={`${place.label} verschieben`}
                title="Ziehen oder mit ↑ ↓ verschieben"
                size="sm"
                variant="subtle"
                className="cursor-grab"
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  move(place.id, event.key === 'ArrowUp' ? -1 : 1);
                }}
              />
              <Toggle
                size="sm"
                icon={place.icon}
                label={place.label}
                checked={shown}
                onChange={(on) => toggle(place.id, on)}
                className="min-w-0 flex-1"
              />
            </li>
          ))}
        </ul>
        <div className="mt-1 flex items-center justify-between gap-2 px-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => keep(() => [])}
            disabled={kept.length === 0}
          >
            Zurücksetzen
          </Button>
          <Button variant="soft" size="xs" onClick={() => setEditing(false)}>
            Fertig
          </Button>
        </div>
      </div>
    );
  }

  const shown = arranged.filter((each) => each.shown);
  return (
    <>
      <div className={cn('flex flex-col gap-0.5', className)} {...(folded ? {} : menu.props)}>
        {shown.map((each) => (
          <Fragment key={each.place.id}>{each.place.row}</Fragment>
        ))}
        {/* All switched off: something stays to bring them back. */}
        {shown.length === 0 && !folded && (
          <Button
            variant="ghost"
            size="xs"
            icon="tune"
            onClick={() => setEditing(true)}
            className="self-start"
          >
            Orte anpassen
          </Button>
        )}
      </div>
      {menu.at && (
        <ContextMenu
          label="Orte der Seitenleiste"
          actions={[{ label: 'Anpassen …', icon: 'tune', onSelect: () => setEditing(true) }]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}
