import { useEffect, useState } from 'react';
import { CLOUD_TRASH_DAYS } from '@slider/shared';
import { useCloudList } from '@/lib/api';
import { ViewSearch } from '@/features/workspaces';
import { AcrossPage } from './components/AcrossPage';
import { useCloud } from './hooks/useCloud';
import type { TypeFilter } from './lib/kinds';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';

/**
 * „Papierkorb“: what was deleted, with where it lay and how long it stays; the kinds as over a
 * place's list.
 */
export function Component() {
  const ui = useCloud();
  // What is refused here is said beside its name, only while one stays.
  const { showRefused } = ui;
  useEffect(showRefused, [showRefused]);
  const files = useCloudList(ui.workspace.id, { scope: 'trash' }).data?.nodes;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TypeFilter>('all');
  return (
    <AcrossPage
      scope="trash"
      mode="trash"
      title="Papierkorb"
      query={query}
      search={<ViewSearch label="Papierkorb durchsuchen" value={query} onChange={setQuery} />}
      filter={filter}
      onFilterChange={setFilter}
      count={files?.length}
      actions={(nodes) =>
        nodes.length > 0 && (
          <Button variant="ghost" onPress={ui.emptyTrash} size="lg">
            <Icon name="deleteForever" data-icon="inline-start" />
            Alles endgültig löschen
          </Button>
        )
      }
      empty={{
        icon: 'delete',
        title: 'Nichts im Papierkorb',
        message: `Was du löschst, liegt hier noch ${CLOUD_TRASH_DAYS} Tage, mit allem, was darin war.`,
      }}
    />
  );
}
