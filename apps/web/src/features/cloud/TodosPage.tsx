import { DEFAULT_COVER } from '@/features/sender';
import { CloudPage } from './components/CloudPage';
import { ScopeTabs } from './components/ScopeTabs';
import { useTodoScope } from './components/todos/TodoList';
import { TodoInbox, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';

/**
 * Cloud's „Aufgaben“: the overview, laid out as Post (the user, 2026-12-21) – its picture over
 * the head, the tabs as the title (all, one's own, the workspace's, then each area's), the
 * statuses as Post's folders under it, one flat list.
 */
export function Component() {
  const { tabs, current } = useTodoScope();
  const inbox = useTodoInbox();
  return (
    <CloudPage
      docTitle="Aufgaben"
      title={<ScopeTabs tabs={tabs} current={current} />}
      cover={DEFAULT_COVER}
      crumbs={[{ label: 'Aufgaben' }]}
      toolbar={<TodoToolbar inbox={inbox} />}
      nodes={[]}
      fill
    >
      {() => <TodoInbox inbox={inbox} />}
    </CloudPage>
  );
}
