import { useCloudHome } from '@/lib/api';
import { useActiveWorkspace } from '@/features/workspaces';
import { showToast } from '@/lib/toast';

/**
 * What the lists of calendars need to know: the workspace, its areas, how to say something – also
 * outside Cloud and Sender, where „Einstellungen“ (`/einstellungen`) stands with no `useCloud`.
 * Only under someone who has a workspace (`CalendarPreferences`).
 */
export function useCalendarPlace() {
  const workspace = useActiveWorkspace()!;
  const home = useCloudHome(workspace.id).data;
  return { workspace, home, notify: showToast };
}
