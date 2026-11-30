import { Outlet } from 'react-router';
import { usePicksPage } from '@/features/cloud';
import { ButtonLink, cn } from '@/ui';
import { MailBody, MailboxTabs, MailToolbar, UnreadFilter } from './components/mail/MailView';
import { useMailView } from './hooks/useMailView';
import { MenuButton } from './components/MenuButton';
import { useSender } from './hooks/useSender';
import { PAGE_HEADER, PAGE_TITLE } from './lib/title';

/**
 * Sender's „Post“: one's mailboxes as the title, „Neue Mail“ and the open one's folders under it,
 * its mail conversations without a colleague on them below – wide, an opened one beside the list;
 * narrow, it takes the page. Mails are picked as on Cloud's page – a box, ⌘/Shift-click, ⌘A –, the
 * bar in the toolbar's place.
 */
export function Component() {
  const ui = useSender();
  const view = useMailView();
  // Taken apart: the refs in it go to `ref` alone, the rest is read while rendering.
  const { bar, box, contentRef, menu, onMouseDown, provide, style } = usePicksPage();
  if (view.threadId && !view.wide) return <Outlet />;
  return (
    <section
      aria-label="Post"
      className="flex min-h-0 flex-1 flex-col gap-3"
      style={style}
      onMouseDown={onMouseDown}
    >
      <header className={PAGE_HEADER}>
        <MenuButton />
        <h1 className={cn(PAGE_TITLE, 'flex')}>
          <MailboxTabs view={view} />
        </h1>
        {/* „Ungelesen“ beside „Postfächer“: on or off, for every mailbox. */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <UnreadFilter view={view} />
          <ButtonLink to={ui.mailAccountsPath} variant="ghost" icon="settings" size="sm">
            <span className="max-sm:sr-only">Postfächer</span>
          </ButtonLink>
        </div>
      </header>
      {/* Toolbar and list 20px apart as Cloud's page (`gap-5`): the list reaches up into that
          room (`MailBody`), its rows fade right under the toolbar, as a chat's messages do. */}
      <div
        className={cn('flex min-h-0 flex-1 flex-col gap-5', !view.account && !view.all && 'pt-2')}
      >
        {(view.account || view.all) && (bar ?? <MailToolbar view={view} />)}
        {/* The list scrolls in itself (`MailBody`): the box is drawn over it, as on Cloud's page. */}
        <div ref={contentRef} className="relative flex min-h-0 flex-1 flex-col">
          {provide(<MailBody view={view} />)}
          {box}
        </div>
      </div>
      {menu}
    </section>
  );
}
