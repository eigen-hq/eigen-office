import { DEFAULT_COVER } from '@/features/sender';
import { useAreaSettings } from './components/AreaSettings';
import { CloudPage } from './components/CloudPage';
import { TodoInbox, TodoTitle, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';
import { useTodoScope } from './components/todos/TodoList';
import { useCloud } from './hooks/useCloud';
import { WORKSPACE_SCOPE } from './lib/scopes';

/**
 * Cloud's „Aufgaben“: the overview, laid out as Post (the user, 2026-12-21) – its picture over
 * the head, the place open as the title, its project beside it (each a choice), the
 * statuses as Post's folders under it, one flat list. An area open (the workspace's too): its
 * picture and its „Einstellungen“, as on its own page; „Alle“ and „Meine“ the clouds of the hour.
 */
export function Component() {
  const inbox = useTodoInbox();
  const ui = useCloud();
  const { current } = useTodoScope();
  const area =
    ui.home?.areas.find((each) =>
      current === WORKSPACE_SCOPE ? each.root : each.id === current,
    ) ?? null;
  const settings = useAreaSettings(area);
  return (
    <CloudPage
      docTitle="Aufgaben"
      title={<TodoTitle />}
      cover={settings.preview ?? area?.cover ?? DEFAULT_COVER}
      crumbs={[{ label: 'Aufgaben' }]}
      toolbar={<TodoToolbar inbox={inbox} />}
      {...(settings.menu && { actions: settings.menu })}
      nodes={[]}
      fill
    >
      {() => <TodoInbox inbox={inbox} />}
    </CloudPage>
  );
}
