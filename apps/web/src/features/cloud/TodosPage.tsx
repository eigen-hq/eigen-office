import { DEFAULT_COVER } from '@/features/sender';
import { CloudPage } from './components/CloudPage';
import { TodoInbox, TodoTitle, TodoToolbar, useTodoInbox } from './components/todos/TodoInbox';
import { useTodoScope } from './components/todos/TodoList';
import { useCloud } from './hooks/useCloud';
import { ALL_SCOPE, OWN_SCOPE, WORKSPACE_SCOPE } from './lib/scopes';
import { areaCover, withOwnArea } from './lib/areas';

/**
 * Cloud's „Aufgaben“: the overview, laid out as Post (the user, 2026-12-21) – its picture over
 * the head, the place open as the title, its project beside it (each a choice), the
 * statuses as Post's folders under it, one flat list. An area open (the workspace's and one's
 * own – „Meine“ – too): its picture as on its own page, changed only there; „Alle“ none (the
 * user, 2026-12-21).
 */
export function Component() {
  const inbox = useTodoInbox();
  const ui = useCloud();
  const { current } = useTodoScope();
  const area =
    current === OWN_SCOPE
      ? (ui.home?.ownArea ?? null)
      : (ui.home?.areas.find((each) =>
          current === WORKSPACE_SCOPE ? each.root : each.id === current,
        ) ?? null);
  return (
    <CloudPage
      docTitle="Aufgaben"
      title={<TodoTitle />}
      cover={
        current === ALL_SCOPE
          ? null
          : ((area && areaCover(area, withOwnArea(ui.home) ?? [])) ?? DEFAULT_COVER)
      }
      crumbs={[{ label: 'Aufgaben' }]}
      toolbar={<TodoToolbar inbox={inbox} />}
      nodes={[]}
      fill
    >
      {() => <TodoInbox inbox={inbox} />}
    </CloudPage>
  );
}
