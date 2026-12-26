import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { SegmentedControl } from '@/components/segmented-control';
import { Input } from '@/components/ui/input';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { UnderHead } from '@/lib/head-row';
import { PAGE_COVERS } from '@/lib/page-covers';
import { PAGE_ROW_INSET, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { CheckIcon, PencilSimpleIcon, UserCheckIcon, UsersIcon } from '@phosphor-icons/react';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { GroupPeople, nameProps, PickedPeople, useNewGroup } from './components/GroupDraft';
import { useCloud } from './hooks/useCloud';
import { COMMUNITY_QUERY } from './lib/areas';

const TABS = ['team', 'ausgewaehlt'] as const;
type Tab = (typeof TABS)[number];

/** Scrolls in itself under a phone's head, its rows as high as ever. */
const LIST = cn('head-list head-room overflow-y-auto *:shrink-0', LIST_AT_FOOT, LIST_FOOT_ROOM);

/**
 * „Neue Gruppe“ in a window too narrow for „Team“'s column (there it is drafted in the column,
 * `GroupDraft`): a page as every other (the user, 2026-12-26) – its title, under it the tabs, the
 * workspace's people and those picked; on a phone the search a row floating over the bar, in that
 * back at the left and „Erstellen“ at the right.
 */
export function Component() {
  const ui = useCloud();
  const navigate = useNavigate();
  const wide = useMediaQuery(COMMUNITY_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const typing = useScreenKeyboard();
  const team = routes.cloudTeam(ui.workspace.id);
  const [tab, setTab] = useState<Tab>('team');
  const { draft } = useNewGroup((to) => void navigate(to ?? team, { replace: true }));
  if (wide) return <Navigate to={team} replace />;
  const make = (
    <HeadButton
      label="Erstellen"
      icon={CheckIcon}
      first
      isDisabled={!draft.ready}
      onPress={draft.save}
    />
  );
  return (
    <CloudPage
      docTitle="Neue Gruppe"
      title="Neue Gruppe"
      cover={PAGE_COVERS.team}
      crumbs={[{ label: 'Team', to: team }, { label: 'Neue Gruppe' }]}
      barRow={team}
      nodes={[]}
      fill
      searchRow="over"
      tab={{ of: 'neue-gruppe', at: [TABS.indexOf(tab)] }}
      // The keyboard hides the bar: up here meanwhile, as a new mail's „Senden“.
      actions={phone && typing && make}
      toolbar={
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <SegmentedControl<Tab>
            label="Personen der neuen Gruppe"
            segments={[
              { value: 'team', label: 'Team', icon: UsersIcon },
              {
                value: 'ausgewaehlt',
                label: 'Ausgewählt',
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
              label="Personen suchen"
              value={draft.query}
              onChange={draft.setQuery}
              fill
            />
            <BarMake>{make}</BarMake>
          </PageTools>
        </div>
      }
    >
      {() => (
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          {/* A row as a new mail's subject. */}
          <UnderHead>
            <div className={cn('flex items-center gap-3 text-sm', rowHeightClass, PAGE_ROW_INSET)}>
              <span className={rowMarkClass}>
                <PencilSimpleIcon className="size-4 text-muted-foreground" />
              </span>
              <Input
                {...nameProps(draft)}
                className="flex-1 border-0 px-0 text-sm dark:bg-transparent"
              />
            </div>
          </UnderHead>
          {tab === 'team' ? (
            <GroupPeople draft={draft} className={LIST} />
          ) : (
            <PickedPeople
              draft={draft}
              where="Wähle unter „Team“, wer dabei sein soll."
              searched
              className={LIST}
            />
          )}
        </div>
      )}
    </CloudPage>
  );
}
