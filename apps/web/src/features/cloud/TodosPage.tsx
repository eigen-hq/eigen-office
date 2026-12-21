import { DEFAULT_COVER } from '@/features/sender';
import { CloudPage } from './components/CloudPage';
import { TodoInbox, TodoTitle, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';

/**
 * Cloud's „Aufgaben“: the overview, laid out as Post (the user, 2026-12-21) – its picture over
 * the head, the place open as the title, its project beside it (each a choice), the
 * statuses as Post's folders under it, one flat list.
 */
export function Component() {
  const inbox = useTodoInbox();
  return (
    <CloudPage
      docTitle="Aufgaben"
      title={<TodoTitle />}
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
