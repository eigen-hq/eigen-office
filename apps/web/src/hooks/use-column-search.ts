import { useState } from 'react';
import { searchFold } from '@slider/shared';

/**
 * A list's columns searched in by their heads (`ColumnLabel`'s `search`): what is typed in each –
 * `empty` names them –, forgotten where `key` changes (another place or tab). `within` keeps of a
 * list what holds every word of every column searched, each where it stands (`textOf`).
 */
export function useColumnSearch<Name extends string>(empty: Record<Name, string>, key = '') {
  const [state, setState] = useState({ key, typed: empty });
  const typed = state.key === key ? state.typed : empty;
  const asked = (Object.keys(typed) as Name[])
    .map((name) => [name, searchFold(typed[name].trim()).split(/\s+/).filter(Boolean)] as const)
    .filter(([, words]) => words.length > 0);
  return {
    /** Something is typed: the heads stay, even over nothing found. */
    searching: asked.length > 0,
    column: (name: Name) => ({
      value: typed[name],
      onChange: (value: string) => setState({ key, typed: { ...typed, [name]: value } }),
    }),
    within: <T>(items: readonly T[], textOf: (item: T, name: Name) => string): readonly T[] =>
      asked.length === 0
        ? items
        : items.filter((item) =>
            asked.every(([name, words]) => {
              const said = searchFold(textOf(item, name));
              return words.every((word) => said.includes(word));
            }),
          ),
  };
}
