import { createContext, use, useCallback, useState } from 'react';

/**
 * Where a call stands in the page: in the head of its own conversation (`head`), at the foot of the list's column („Bereiche“, „Team“), at the
 * side bar's foot, or over the page's content (large). The pages say where (`CallPlace`), the
 * provider around the router puts the call there – it knows no route itself.
 */
export type CallPlaceName = 'head' | 'column' | 'bar' | 'page';

type Places = Record<CallPlaceName, HTMLElement | null>;
const NONE: Places = { head: null, column: null, bar: null, page: null };

type SetPlace = (name: CallPlaceName, set: (was: HTMLElement | null) => HTMLElement | null) => void;

/** `null` outside the provider (tests of single pages). */
export const CallPlacesContext = createContext<SetPlace | null>(null);

export function useCallPlaces() {
  const [places, setPlaces] = useState(NONE);
  const setPlace = useCallback<SetPlace>((name, set) => {
    setPlaces((was) => {
      const next = set(was[name]);
      return next === was[name] ? was : { ...was, [name]: next };
    });
  }, []);
  return [places, setPlace] as const;
}

/** The ref of a place: there while its element is. */
export function useCallPlaceRef(name: CallPlaceName) {
  const setPlace = use(CallPlacesContext);
  return useCallback(
    (element: HTMLElement | null) => {
      if (!element || !setPlace) return;
      setPlace(name, () => element);
      return () => setPlace(name, (was) => (was === element ? null : was));
    },
    [setPlace, name],
  );
}
