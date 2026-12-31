import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { Unsent } from '../kept-unsent';
import { goneIsDone, heldList, unsentChange } from './unsent';

/**
 * A plain list of things one makes, changes and deletes – signatures, rules, contacts, calendars –
 * as three kinds of what waits (`unsent.ts`). A new one has its id from here: the server takes a
 * repeat as the one it has.
 */
export function unsentItems<Args, Item extends { id: string }>({
  name,
  over,
  scope,
  keyOf,
  create,
  change,
  remove,
  gone,
  settle,
}: {
  name: string;
  over: readonly string[];
  scope: (args: Args) => string;
  /** Where the list is held. */
  keyOf: (args: Args) => QueryKey;
  create: (args: Args, item: Item) => Promise<Item>;
  change: (id: string, patch: Partial<Item>) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  /** Where else a deleted one shows. */
  gone?: (queryClient: QueryClient, args: Args, id: string) => void;
  settle: (queryClient: QueryClient, args: Args) => void;
}) {
  const put = (queryClient: QueryClient, args: Args, next: (list: Item[]) => Item[]) =>
    queryClient.setQueryData<Item[]>(keyOf(args), (list) => list && next(list));
  return {
    added: unsentChange<Args, Item, Item>({
      name: `${name}-add`,
      over,
      scope,
      idOf: ({ id }) => id,
      send: ({ args, input }) => create(args, input),
      show: (queryClient, { args, input }) => {
        const list = heldList<Item>(queryClient, keyOf(args));
        if (list && !list.some(({ id }) => id === input.id))
          queryClient.setQueryData<Item[]>(keyOf(args), [...list, input]);
      },
      placed: (queryClient, { args, input }: Unsent<Args, Item>, item) =>
        put(queryClient, args, (list) => list.map((each) => (each.id === input.id ? item : each))),
      settle,
    }),
    changed: unsentChange<Args, Partial<Item> & { id: string }>({
      name: `${name}-change`,
      over,
      scope,
      send: ({ input: { id, ...patch } }) => change(id, patch as Partial<Item>),
      show: (queryClient, { args, input }) =>
        put(queryClient, args, (list) =>
          list.map((each) => (each.id === input.id ? { ...each, ...input } : each)),
        ),
      settle,
    }),
    deleted: unsentChange<Args, { id: string }>({
      name: `${name}-delete`,
      over,
      scope,
      send: ({ input }) => goneIsDone(remove(input.id)),
      show: (queryClient, { args, input }) => {
        put(queryClient, args, (list) => list.filter((each) => each.id !== input.id));
        gone?.(queryClient, args, input.id);
      },
      settle,
    }),
  };
}
