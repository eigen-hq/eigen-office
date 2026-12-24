import { usePeopleDirectory } from '@/features/chat';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's „Kontakte“ (a place of the side bar, off until turned on under „Anpassen“): everyone of
 * the workspace as tiles or a list (`usePeopleDirectory`).
 */
export function Component() {
  const ui = useCloud();
  const { toolbar, body, tab } = usePeopleDirectory(ui.workspace.id, ui.userId);
  return (
    <CloudPage
      docTitle="Kontakte"
      title="Kontakte"
      cover={PAGE_COVERS.contacts}
      crumbs={[{ label: 'Kontakte' }]}
      nodes={[]}
      tab={tab}
      target={null}
      toolbar={toolbar}
    >
      {() => <div className="pt-2">{body}</div>}
    </CloudPage>
  );
}
