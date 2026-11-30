import { usePeopleDirectory } from './components/PeopleDirectory';
import { MenuButton } from './components/MenuButton';
import { useSender } from './hooks/useSender';
import { PAGE_HEADER, PAGE_TITLE } from './lib/title';

/**
 * Sender's „Kontakte“ (a place of the side bar, on at first): everyone of the workspace as tiles
 * or a list (`usePeopleDirectory`, as in Cloud).
 */
export function Component() {
  const ui = useSender();
  const { toolbar, body } = usePeopleDirectory(ui.workspace.id, ui.me.id);
  return (
    <section aria-label="Kontakte" className="flex min-h-0 flex-1 flex-col gap-3">
      <header className={PAGE_HEADER}>
        <MenuButton />
        <h1 className={`${PAGE_TITLE} min-w-0 flex-1`}>Kontakte</h1>
      </header>
      {toolbar}
      <div className="min-h-0 flex-1 overflow-y-auto pt-2">{body}</div>
    </section>
  );
}
