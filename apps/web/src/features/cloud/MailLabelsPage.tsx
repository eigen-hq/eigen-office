import { MailLabels } from '@/features/sender';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/** Cloud's „Labels“: every label Post gives a mail conversation, and what it means. */
export function Component() {
  const ui = useCloud();
  return (
    <CloudPage
      docTitle="Labels"
      title="Labels"
      subtitle="Jede Unterhaltung bekommt ein Label nach ihrer neuesten empfangenen Mail – keins, wo es nicht sicher ist."
      crumbs={[{ label: 'Post', to: routes.cloudMail(ui.workspace.id) }, { label: 'Labels' }]}
      nodes={[]}
    >
      {() => <MailLabels />}
    </CloudPage>
  );
}
