import { useState } from 'react';
import { Section, SegmentedControl, type ShowToast } from '@/ui';
import { UsersTable } from './UsersTable';
import { WorkspacesTable } from './WorkspacesTable';

type Tab = 'workspaces' | 'users';

const TABS = [
  {
    value: 'workspaces',
    label: 'Workspaces',
    description:
      'Größe und Plan, nie ihre Inhalte. Gesperrt öffnet sie niemand mehr, nur Austreten geht.',
  },
  {
    value: 'users',
    label: 'Personen',
    description:
      'Gesperrt meldet sich ein Konto nirgends mehr an. Seine Daten und Mitgliedschaften bleiben.',
  },
] as const satisfies readonly { value: Tab; label: string; description: string }[];

/**
 * Workspaces and accounts of the instance, one table at a time, to find and act on them – on
 * eigen-platform (`oneWorkspace`) the accounts alone: the company's workspace is the only one.
 */
export function DirectoryCard({
  plans,
  userId,
  oneWorkspace = false,
  onNotify,
}: {
  plans: boolean;
  userId: string;
  oneWorkspace?: boolean;
  onNotify: ShowToast;
}) {
  const [picked, setTab] = useState<Tab>('workspaces');
  const tab = oneWorkspace ? 'users' : picked;
  return (
    <Section
      title="Verzeichnis"
      description={
        oneWorkspace
          ? 'Die Konten verwaltet die Plattform: wer dort dazukommt oder geht, kommt und geht hier mit.'
          : TABS.find((each) => each.value === tab)?.description
      }
      density="compact"
      asideOnPhones="below"
      aside={
        !oneWorkspace && (
          <SegmentedControl
            label="Verzeichnis"
            mode="tabs"
            segments={TABS}
            value={tab}
            onChange={setTab}
          />
        )
      }
    >
      {tab === 'workspaces' ? (
        <WorkspacesTable plans={plans} onNotify={onNotify} />
      ) : (
        <UsersTable userId={userId} oneWorkspace={oneWorkspace} onNotify={onNotify} />
      )}
    </Section>
  );
}
