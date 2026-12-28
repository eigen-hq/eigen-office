import { CloudPage } from './components/CloudPage';
import { ProjectOverview } from './components/todos/ProjectOverview';
import { TodoInbox, TodoTitle, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';
import { useTodoScope } from './components/todos/TodoList';
import { useScopeCover } from './hooks/useScopeCover';
import { t } from '@/lib/i18n';

/**
 * Cloud's „Aufgaben“: the overview, laid out as Post (the user, 2026-12-21) – its picture over
 * the head, the place open as the title, its project beside it (each a choice), the
 * statuses as Post's folders under it, one flat list. An area open (the workspace's and one's
 * own – „Meine“ – too): its picture as on its own page, changed only there; „Alle“ has the
 * page's (the user, 2026-12-22).
 */
export function Component() {
  const inbox = useTodoInbox();
  const { current } = useTodoScope();
  const cover = useScopeCover(current);
  const tab = { of: 'aufgaben', at: [inbox.viewAt] };
  const head = {
    docTitle: t('Aufgaben'),
    title: <TodoTitle />,
    cover,
    crumbs: [{ label: t('Aufgaben') }],
    tab,
  };
  if (inbox.view === 'overview') return <ProjectOverview inbox={inbox} chrome={head} />;
  return (
    <CloudPage {...head} toolbar={<TodoToolbar inbox={inbox} />} nodes={[]} fill>
      {() => <TodoInbox inbox={inbox} />}
    </CloudPage>
  );
}
