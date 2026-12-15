import { Section, type ShowToast } from '@/ui';
import { UsersTable } from './UsersTable';

/**
 * The accounts of the installation, to find and act on them – its workspace is the one (the user,
 * 2026-12-15), so no table of workspaces. On eigen-platform the platform runs the accounts.
 */
export function DirectoryCard({
  userId,
  platform = false,
  onNotify,
}: {
  userId: string;
  platform?: boolean;
  onNotify: ShowToast;
}) {
  return (
    <Section
      title="Personen"
      description={
        platform
          ? 'Die Konten verwaltet die Plattform: wer dort dazukommt oder geht, kommt und geht hier mit.'
          : 'Gesperrt meldet sich ein Konto nirgends mehr an. Seine Daten und Mitgliedschaften bleiben.'
      }
      density="compact"
    >
      <UsersTable userId={userId} onNotify={onNotify} />
    </Section>
  );
}
