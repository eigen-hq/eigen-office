import { useEffect, useState } from 'react';
import { CLOUD_TRASH_DAYS, searchFold } from '@slider/shared';
import { useCloudList, useTrashedDecks } from '@/lib/api';
import { ViewSearch } from '@/features/workspaces';
import { Button } from '@/ui';
import { AcrossPage } from './components/AcrossPage';
import type { CloudAlong } from './components/CloudPage';
import { TrashedDeckItem } from './components/TrashedDeckItem';
import { useCloud } from './hooks/useCloud';
import type { TypeFilter } from './lib/kinds';

/**
 * „Papierkorb“: what was deleted – the files, and the presentations out of Slider drawn as files
 * in the same list, picked with them –, with where it lay and how long it stays; the kinds as over
 * a place's list.
 */
export function Component() {
  const ui = useCloud();
  // What was refused here is said only while one stays.
  const { forgetRefused } = ui;
  useEffect(() => forgetRefused, [forgetRefused]);
  // A presentation whose file lies here already shows as that file – restored or deleted for
  // good, the presentation goes along (`trashNodes`, `restoreNodes`); only those without one stand
  // on their own.
  const files = useCloudList(ui.workspace.id, { scope: 'trash' }).data?.nodes;
  const fileIds = new Set(files?.map((node) => node.id));
  const decks = (useTrashedDecks(ui.workspace.id).data ?? []).filter(
    (deck) => files && !(deck.cloudNodeId && fileIds.has(deck.cloudNodeId)),
  );
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TypeFilter>('all');
  const needle = searchFold(query.trim());
  // Presentations are files of that kind: under „Alle“ and „Präsentationen“ only.
  const found =
    filter === 'all' || filter === 'presentations'
      ? decks.filter((deck) => searchFold(deck.title).includes(needle))
      : [];
  // Picked with the files, brought back or deleted for good with them – as the files' own actions.
  const pickedOf = (ids: readonly string[]) => found.filter((deck) => ids.includes(deck.id));
  const along: CloudAlong = {
    ids: found.map((deck) => deck.id),
    actions: (ids, nodes) => [
      {
        label: 'Wiederherstellen',
        icon: 'history',
        onSelect: () => ui.restore(nodes, pickedOf(ids)),
      },
      {
        label: 'Endgültig löschen',
        icon: 'deleteForever',
        tone: 'danger',
        onSelect: () => ui.purge(nodes, pickedOf(ids)),
      },
    ],
    remove: (ids, nodes) => () => ui.purge(nodes, pickedOf(ids)),
  };
  return (
    <AcrossPage
      scope="trash"
      mode="trash"
      title="Papierkorb"
      query={query}
      search={<ViewSearch label="Papierkorb durchsuchen" value={query} onChange={setQuery} />}
      filter={filter}
      onFilterChange={setFilter}
      count={files && files.length + decks.length}
      actions={(nodes) =>
        nodes.length > 0 && (
          <Button variant="ghost" icon="deleteForever" onClick={ui.emptyTrash}>
            Alles endgültig löschen
          </Button>
        )
      }
      filled={found.length > 0}
      along={along}
      items={(view, selection) =>
        found.length > 0
          ? found.map((deck) => (
              <TrashedDeckItem
                key={deck.id}
                deck={deck}
                view={view}
                selection={selection}
                onNotify={ui.notify}
              />
            ))
          : null
      }
      empty={{
        icon: 'delete',
        title: 'Nichts im Papierkorb',
        message: `Was du löschst, liegt hier noch ${CLOUD_TRASH_DAYS} Tage, mit allem, was darin war.`,
      }}
    />
  );
}
