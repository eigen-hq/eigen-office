import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { SegmentedControl } from '@/components/segmented-control';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PAGE_COVERS } from '@/lib/page-covers';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { CheckIcon, UserCheckIcon, UsersIcon } from '@phosphor-icons/react';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { GroupName, PeopleLeft, PickedPeople, useNewGroup } from './components/GroupDraft';
import { useCloud } from './hooks/useCloud';
import { COMMUNITY_QUERY } from './lib/areas';
import { t } from '@/lib/i18n';

const TABS = ['team', 'ausgewaehlt'] as const;
type Tab = (typeof TABS)[number];

/** Scrolls in itself under a phone's head, its rows as high as ever. */
const LIST = cn('head-list head-room overflow-y-auto *:shrink-0', LIST_AT_FOOT, LIST_FOOT_ROOM);

/**
 * „Neue Gruppe“ in a window too narrow for „Team“'s column (there it is drafted in the column,
 * `GroupDraft`): a page as every other (the user, 2026-12-26) – its name typed in the title, under it the tabs, the
 * workspace's people not picked yet and those picked; on a phone the search a row floating over the bar, in that
 * back at the left and „Erstellen“ at the right – only there, also while one types.
 */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const team = routes.cloudTeam(ui.workspace.id);
  const [tab, setTab] = useState<Tab>('team');
  const { draft } = useNewGroup((to) => void navigate(to ?? team, { replace: true }));
  if (wide) return <Navigate to={team} replace />;
  return (
    <CloudPage
      docTitle={t('Neue Gruppe')}
      title={<GroupName draft={draft} />}
      cover={PAGE_COVERS.team}
      crumbs={[{ label: t('Team'), to: team }, { label: t('Neue Gruppe') }]}
      barRow={team}
      nodes={[]}
      fill
      searchRow="over"
      tab={{ of: 'neue-gruppe', at: [TABS.indexOf(tab)] }}
      toolbar={
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl<Tab>
            label={t('Personen der neuen Gruppe')}
            segments={[
              { value: 'team', label: t('Team'), icon: UsersIcon },
              {
                value: 'ausgewaehlt',
                label: t('Ausgewählt'),
                icon: UserCheckIcon,
                count: draft.picked.length,
              },
            ]}
            value={tab}
            onChange={setTab}
            className="min-w-0"
          />
          <PageTools className="ml-auto min-w-0">
            <ViewSearch
              label={t('Personen suchen')}
              value={draft.query}
              onChange={draft.setQuery}
              fill
            />
            <BarMake>
              <HeadButton
                label={t('Erstellen')}
                icon={CheckIcon}
                first
                isDisabled={!draft.ready}
                onPress={draft.save}
              />
            </BarMake>
          </PageTools>
        </div>
      }
    >
      {() =>
        tab === 'team' ? (
          <PeopleLeft draft={draft} className={LIST} />
        ) : (
          <PickedPeople
            draft={draft}
            where={t('Wähle unter „Team“, wer dabei sein soll.')}
            searched
            className={LIST}
          />
        )
      }
    </CloudPage>
  );
}
