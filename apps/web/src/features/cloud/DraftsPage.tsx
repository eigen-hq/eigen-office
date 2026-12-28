import { useState } from 'react';
import {
  DRAFT_KINDS,
  DraftList,
  draftsOf,
  useWorkspaceDrafts,
  type DraftKind,
} from '@/features/chat';
import { ViewSearch } from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CloudPage } from './components/CloudPage';
import { ListToolbar } from './components/ListToolbar';
import { t } from '@/lib/i18n';

/**
 * Cloud's „Entwürfe“: what was written and not sent – in a conversation, to an agent, as a mail –,
 * as in the chats, always as rows. Over it as over „Dateien“: what kind on the left, the search right –
 * also without any draft, as every page's tabs.
 */
export function Component() {
  const all = useWorkspaceDrafts();
  const [kind, setKind] = useState<DraftKind>('all');
  const [query, setQuery] = useState('');
  const segments = DRAFT_KINDS.map((each) => ({
    ...each,
    count: draftsOf(all, each.value, '').length,
  }));
  return (
    <CloudPage
      docTitle={t('Entwürfe')}
      title={t('Entwürfe')}
      cover={PAGE_COVERS.drafts}
      searchRow
      crumbs={[{ label: t('Entwürfe') }]}
      nodes={[]}
      tab={{ of: 'entwuerfe', at: [DRAFT_KINDS.findIndex((each) => each.value === kind)] }}
      toolbar={
        <ListToolbar
          lead={
            <SegmentedControl
              label={t('Nach Art filtern')}
              segments={segments}
              value={kind}
              onChange={setKind}
              className="shrink-0"
            />
          }
          search={
            <ViewSearch label={t('Entwürfe durchsuchen')} value={query} onChange={setQuery} fill />
          }
        />
      }
    >
      {() => <DraftList query={query} kind={kind} />}
    </CloudPage>
  );
}
