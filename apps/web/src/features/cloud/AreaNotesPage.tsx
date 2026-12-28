import { Navigate, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { useAreaHead } from './components/AreaViews';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { withOwnArea } from './lib/areas';
import { NotesView } from './NotesPage';
import { t } from '@/lib/i18n';

/**
 * An area's notes: „Notizen“ as on its own page (the user, 2026-12-28) – the same list, search and
 * „Neue Notiz“, a note open beside it –, the place fixed.
 */
export function Component() {
  const { areaId = '' } = useParams();
  const ui = useCloud();
  const areas = withOwnArea(ui.home);
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const head = useAreaHead(area, 'notes');
  // Gone or not one's to see: the area's own page says so.
  if (areas && !area) return <Navigate to={routes.cloudArea(ui.workspace.id, areaId)} replace />;
  if (!area)
    return (
      <CloudPage docTitle={t('Notizen')} {...head} nodes={[]}>
        {() => null}
      </CloudPage>
    );
  // Another area's are another page: nothing begun in one goes on in the other.
  return <NotesView key={area.id} within={{ area, head }} />;
}
