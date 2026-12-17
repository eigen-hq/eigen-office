import { WorkspaceViews } from '@/features/workspaces';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * „Aktuell“ – Cloud's start: for now its head alone (title, background picture), the page below
 * empty. The widgets that stood here are gone (the user, 2026-12-15).
 */
export function Component() {
  const { workspace } = useCloud();
  return (
    <CloudPage
      docTitle="Aktuell"
      head="recent"
      title={<WorkspaceViews workspaceId={workspace.id} />}
      crumbs={[{ label: 'Aktuell' }]}
      nodes={[]}
    >
      {() => null}
    </CloudPage>
  );
}
