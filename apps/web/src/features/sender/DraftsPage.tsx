import { usePicksPage } from '@/features/cloud';
import { DraftList } from './components/DraftList';
import { MenuButton } from './components/MenuButton';
import { PAGE_HEADER, PAGE_TITLE } from './lib/title';

/**
 * Sender's „Entwürfe“: what was written and not sent – in a conversation, to an agent, as a mail.
 * Picked as on Cloud's page – a box, ⌘/Shift-click, ⌘A –, the bar beside the title: no toolbar
 * stands here.
 */
export function Component() {
  const picks = usePicksPage();
  return (
    <section
      aria-label="Entwürfe"
      className="flex min-h-0 flex-1 flex-col gap-3"
      style={picks.style}
      onMouseDown={picks.onMouseDown}
    >
      <header className={PAGE_HEADER}>
        <MenuButton />
        <h1 className={PAGE_TITLE}>Entwürfe</h1>
        {/* As high as the title: the list under it stays where it is as the bar comes. */}
        {picks.bar && <div className="flex h-9 min-w-0 flex-1 items-center">{picks.bar}</div>}
      </header>
      <div ref={picks.scrollRef} className="min-h-0 flex-1 overflow-y-auto pt-2 pb-6">
        <div ref={picks.contentRef} className="relative min-h-full">
          {picks.provide(<DraftList />)}
          {picks.box}
        </div>
      </div>
      {picks.menu}
    </section>
  );
}
