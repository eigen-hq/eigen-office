import { MenuButton } from './components/MenuButton';
import { PAGE_HEADER, PAGE_TITLE } from './lib/title';

/**
 * Sender's start („Aktuell“, `nachrichten` itself): for now its title alone, the page below empty.
 * The widgets that stood here are gone (the user, 2026-12-15).
 */
export function Component() {
  return (
    <section aria-label="Aktuell" className="flex min-h-0 flex-1 flex-col gap-3">
      <header className={PAGE_HEADER}>
        <MenuButton />
        <h1 className={PAGE_TITLE}>Aktuell</h1>
      </header>
    </section>
  );
}
