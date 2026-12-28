import { NewMailbox } from '@/features/chat';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { t } from '@/lib/i18n';

/** Cloud's „Neues Postfach“: the form alone, its agent beside it. */
export function Component() {
  const ui = useCloud();
  return (
    <CloudPage
      docTitle={t('Neues Postfach')}
      title={t('Neues Postfach')}
      crumbs={[
        { label: t('Post'), to: routes.cloudMail(ui.workspace.id) },
        { label: t('Einstellungen'), to: routes.cloudMailAccounts(ui.workspace.id) },
        { label: t('Neues Postfach') },
      ]}
      nodes={[]}
    >
      {() => <NewMailbox />}
    </CloudPage>
  );
}
