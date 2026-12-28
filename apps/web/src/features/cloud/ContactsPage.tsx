import { usePeopleDirectory } from '@/features/chat';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { t } from '@/lib/i18n';

/**
 * Cloud's „Kontakte“ (a place of the side bar): everyone of
 * the workspace as tiles or a list (`usePeopleDirectory`).
 */
export function Component() {
  const ui = useCloud();
  const { toolbar, body, tab } = usePeopleDirectory(ui.workspace.id, ui.userId);
  return (
    <CloudPage
      docTitle={t('Kontakte')}
      title={t('Kontakte')}
      cover={PAGE_COVERS.contacts}
      searchRow
      crumbs={[{ label: t('Kontakte') }]}
      nodes={[]}
      tab={tab}
      toolbar={toolbar}
    >
      {() => body}
    </CloudPage>
  );
}
