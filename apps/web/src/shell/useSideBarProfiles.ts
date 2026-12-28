import {
  KEPT_SIDE_BAR_PLACES,
  KEPT_SIDE_BAR_PROFILES,
  keptSideBarPlacesSchema,
  keptSideBarProfilesSchema,
  MAX_SIDE_BAR_PROFILES,
  type KeptSideBarPlaces,
  type KeptSideBarProfiles,
} from '@slider/shared';
import { useSyncExternalStore } from 'react';
import { useKept } from '@/lib/api';
import { createStoredStore } from '@/lib/storage';
import { t } from '@/lib/i18n';

/** The first profile: always there, its places those kept before there were profiles. */
const FIRST = 'first';
const NO_PLACES: KeptSideBarPlaces = [];
const NO_PROFILES: KeptSideBarProfiles = { more: [] };

/** The id of the one shown, in this browser. */
const shown = createStoredStore({
  key: 'slider.sideBarProfile.cloud',
  parse: (value) => (typeof value === 'string' ? value : FIRST),
  fallback: FIRST,
});

export interface SideBarProfile {
  id: string;
  name: string;
  places: KeptSideBarPlaces;
  /** Not the first one: it can go again. */
  own: boolean;
}

/**
 * The places of the side bar or a phone's bar in one's order with whether each shows: kept first,
 * then new ones as the app has them.
 */
export function arrangePlaces<Place extends { id: string; available?: boolean }>(
  places: readonly Place[],
  kept: KeptSideBarPlaces,
) {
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

/**
 * „Schnellwechsel“ (the user, 2026-12-25): the side bar's profiles, each with its own places in its
 * own order. They are kept with the account; which one is on, in this browser alone – a phone has
 * no app name to press and would be left with what the computer last had on.
 */
export function useSideBarProfiles() {
  const [firstPlaces, keepFirstPlaces] = useKept(
    KEPT_SIDE_BAR_PLACES,
    'slider.sideBarPlaces.cloud',
    (value) => keptSideBarPlacesSchema.parse(value),
    NO_PLACES,
  );
  const [kept, keep] = useKept(
    KEPT_SIDE_BAR_PROFILES,
    'slider.sideBarProfiles.cloud',
    (value) => keptSideBarProfilesSchema.parse(value),
    NO_PROFILES,
  );
  const profiles: SideBarProfile[] = [
    { id: FIRST, name: kept.first ?? t('Standard'), places: firstPlaces, own: false },
    ...kept.more.map((each) => ({ ...each, own: true })),
  ];
  const currentId = useSyncExternalStore(shown.subscribe, shown.getSnapshot);
  // Deleted, here or on another device: the first one again.
  const current = profiles.find((each) => each.id === currentId) ?? profiles[0]!;

  /** Changes one made beside the first – found by its id in what is kept by then. */
  const change = (id: string, edit: (profile: KeptSideBarProfiles['more'][number]) => object) =>
    keep((now) => ({
      ...now,
      more: now.more.map((each) => (each.id === id ? { ...each, ...edit(each) } : each)),
    }));

  return {
    profiles,
    current,
    pick: shown.set,
    /** On to the next one, after the last the first. */
    next: () => shown.set(profiles[(profiles.indexOf(current) + 1) % profiles.length]!.id),
    canAdd: profiles.length < MAX_SIDE_BAR_PROFILES,
    /** A new one, every place on, and it is the one shown. */
    add: () => {
      const id = crypto.randomUUID();
      const taken = new Set(profiles.map((each) => each.name));
      const number =
        [2, 3].find((each) => !taken.has(t('Profil {{each}}', { each }))) ?? profiles.length + 1;
      void keep((now) =>
        now.more.length < MAX_SIDE_BAR_PROFILES - 1
          ? {
              ...now,
              more: [...now.more, { id, name: t('Profil {{number}}', { number }), places: [] }],
            }
          : now,
      );
      shown.set(id);
    },
    rename: (id: string, name: string) =>
      void (id === FIRST ? keep((now) => ({ ...now, first: name })) : change(id, () => ({ name }))),
    remove: (id: string) =>
      void keep((now) => ({ ...now, more: now.more.filter((each) => each.id !== id) })),
    /** Changes the places of the one shown. */
    keepPlaces: (edit: (places: KeptSideBarPlaces) => KeptSideBarPlaces) =>
      void (current.own
        ? change(current.id, (each) => ({ places: edit(each.places) }))
        : keepFirstPlaces(edit)),
  };
}
