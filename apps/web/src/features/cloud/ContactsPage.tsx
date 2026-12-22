import { usePeopleDirectory } from '@/features/sender';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's „Kontakte“ (a place of the side bar, off until turned on under „Anpassen“): everyone of
 * the workspace as tiles or a list, as in Sender (`usePeopleDirectory`).
 */
export function Component() {
  const ui = useCloud();
  const { toolbar, body } = usePeopleDirectory(ui.workspace.id, ui.userId);
  return (
    <CloudPage
      docTitle="Kontakte"
      title="Kontakte"
      cover={PAGE_COVERS.contacts}
      crumbs={[{ label: 'Kontakte' }]}
      nodes={[]}
      target={null}
      toolbar={toolbar}
    >
      {() => <div className="pt-2">{body}</div>}
    </CloudPage>
  );
}
