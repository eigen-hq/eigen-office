import { cloudAccessAtLeast } from '@slider/shared';
import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { cloudKeys, useCloudNode, useDocument, useRenameCloudNode } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { PathEndProvider } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { PageEditor, PageHostProvider, type PageSyncState } from '@/features/pages';
import { MAIL_SUBJECT, PAGE_HEADER } from '@/features/chat';
import { useCloud } from '../hooks/useCloud';
import { FoldForPage } from '../lib/page-fold';
import { isHomePage, pageTitle } from '../lib/pages';
import { usePageChanges } from '../lib/page-watch';
import { useGiveWayToPanel } from '../lib/panel';
import type { TabPlace } from '@/components/motion';
import { CloudPage, type Crumb } from './CloudPage';
import { Empty, LoadFailed } from './Empty';
import { useCloudPageHost, type PagePlace } from './PageLive';
import { PageOutline } from './PageOutline';
import { PageRow } from './PageRow';
import { Input } from '@/components/ui/input';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { BarActions } from '@/components/bar-actions';
import { Spinner } from '@/components/ui/spinner';
import { Empty as UiEmpty } from '@/components/ui/empty';
import { DownloadSimpleIcon, FileTextIcon, LockSimpleIcon, TrashIcon } from '@phosphor-icons/react';

/*
 * A page open in Cloud: its title, the row under it (the tools on the left, its search on the
 * right), the page under them in one column – its outline at its right where the room is wide
 * enough (`PageOutline`). It opens with the tool it was left with in this tab, the first time with
 * „Ansehen“ in hand – to be read; the
 * tool „Schreiben“ (or a drawing tool) makes the title and the page typable where they stand, Esc
 * or „Ansehen“ ends it – the page is the same picture either way, what changed is saved as it is
 * typed. A page just made opens with „Schreiben“ in hand. Who may only read gets no tools. Its ⋯
 * downloads it (a page is no file among the files to fetch it from) and deletes it – into
 * „Papierkorb“, „Rückgängig“ in the toast. A place's Startseite is not deleted: it is the place's,
 * emptied by hand.
 */

const SYNC_LABEL: Record<PageSyncState, string | null> = {
  saved: null,
  saving: null,
  offline: 'Offline',
  signedOut: 'Abgemeldet',
};

interface PageScreenProps {
  /** The page; `null` for a place's Startseite no one wrote yet (`onTyped` makes it). */
  pageId: string | null;
  place: Omit<PagePlace, 'selfId'>;
  crumbs?: (title: string) => Crumb[];
  barRow?: string;
  lead?: ReactNode;
  /** In the title's place (an area's views); the page's own title otherwise, renamed in it. */
  title?: ReactNode;
  /** Under the title (an area's views as tabs). */
  subtitle?: ReactNode;
  /** A picture over the head (an area's Startseite). */
  cover?: { url: string; dark: boolean | null; preset?: string | null } | null;
  /** Which of the tabs over it the page is (`CloudPage`). */
  tab?: TabPlace | undefined;
  /**
   * In the page's own menu's place (an area's Startseite: its „Einstellungen“) – no „Herunterladen“
   * there for now (the user, 2026-12-21).
   */
  actions?: ReactNode;
  docTitle?: string;
  /** Just made: the caret in it at once. */
  fresh?: boolean;
  /** At the start of the row under the title: the views it stands among (a project's). */
  rowStart?: ReactNode;
  /** What the tool it is left with is kept by (`PageEditor`); the page's file by default. */
  toolKey?: string;
  /** The page without a file typed in: what stands in it now, as Markdown (`PageEditor`). */
  onTyped?: (markdown: () => string) => void;
  /** The page without a file named by hand: that makes it too (a new note). */
  onNamed?: (name: string) => void;
  /**
   * A new note goes by its first line until a title is typed: the title for that line, `null` for
   * none (yet).
   */
  titleFrom?: (firstLine: string) => string | null;
  /** In the right half of a page, beside its list (`ListSplit`), instead of a page of its own. */
  beside?: boolean;
}

/** How long the first line stands still before the note is called by it. */
const NAME_AFTER_MS = 600;

/** What was typed is in the file by then (`page-live.ts`, `FLUSH_MS`): the list beside reads it. */
const LIST_AFTER_MS = 1200;

/** The first line with words in it, as it reads. */
function firstLineOf(root: HTMLElement) {
  for (const block of root.querySelectorAll('.page-body > *')) {
    const line = block.textContent?.trim();
    if (line) return line;
  }
  return '';
}

export function PageScreen({
  pageId,
  place,
  crumbs,
  barRow,
  lead,
  title,
  subtitle,
  cover,
  tab,
  actions: placeActions,
  docTitle,
  fresh = false,
  rowStart,
  toolKey,
  onTyped,
  onNamed,
  titleFrom,
  beside = false,
}: PageScreenProps) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const opened = useDocument(pageId);
  const node = useCloudNode(workspace.id, pageId).data?.node;
  const rename = useRenameCloudNode(workspace.id);
  const host = useCloudPageHost({ ...place, selfId: pageId });
  // A tablet held across: the side bar folds as the page opens, and as the tablet is turned across
  // (`foldForPage` changes with it) – unless unfolded by hand this session (`page-fold.ts`).
  const foldForPage = use(FoldForPage);
  const { pathname } = useLocation();
  useEffect(() => {
    foldForPage?.(pathname);
    // Per page opened and per turn – not again as the path's search changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, foldForPage]);
  const [sync, setSync] = useState<PageSyncState>('saved');
  // Written in beside its list: the start of its words and its time there follow – once it stands
  // still, and also when one has left it by then.
  const queryClient = useQueryClient();
  const listTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const synced = (state: PageSyncState) => {
    setSync(state);
    if (!beside || state !== 'saved') return;
    clearTimeout(listTimer.current);
    listTimer.current = setTimeout(
      () =>
        void queryClient.invalidateQueries({
          queryKey: cloudKeys.lists(workspace.id),
        }),
      LIST_AFTER_MS,
    );
  };
  const [named, setNamed] = useState<string | null>(null);
  // The page's text, for the row's search; the row's place for the tools.
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  // „Schreiben“ (or a drawing tool) in hand: the title typable too – as `PageEditor` says once open.
  const [writing, setWriting] = useState(fresh || pageId === null);
  // Esc in the title: a new field from the name, the typed text gone.
  const [titleRound, setTitleRound] = useState(0);

  const document = opened.data?.document;
  const name = named ?? (document ? pageTitle(document.fileName) : '');
  // No file yet: only who may write there is shown it to type in (`PlaceHome`).
  const canEdit = pageId === null || (document?.permissions.canEdit ?? false);
  const status = opened.error instanceof ApiError ? opened.error.status : 0;

  // Typed by hand: it no longer follows the first line. Typed before there is a file: kept for it.
  const byHand = useRef(false);
  const waiting = useRef<string | null>(null);
  // Called so by its first line: named otherwise since (in the list), it no longer follows it.
  const byLine = useRef<string | null>(null);
  const commitName = (next: string, quiet = false) => {
    const clean = next.trim();
    if (!document && clean && onNamed) {
      setNamed(clean);
      waiting.current = clean;
      onNamed(clean);
      return;
    }
    if (!document || !clean || clean === pageTitle(document.fileName)) {
      setNamed(null);
      return;
    }
    const ending = /\.(md|markdown)$/i.exec(document.fileName)?.[0] ?? '.md';
    setNamed(clean);
    rename.mutate(
      { id: document.id, name: `${clean}${ending}` },
      {
        // The page knows its name now: renamed in the list beside it, it shows that one.
        onSuccess: () => setNamed(null),
        onError: (error) => {
          setNamed(null);
          byLine.current = null;
          if (!quiet) host.notify(error.message, 'danger');
        },
      },
    );
  };
  const nameWaiting = useEffectEvent(() => {
    if (waiting.current) commitName(waiting.current);
    waiting.current = null;
  });
  const documentId = document?.id;
  useEffect(() => {
    if (documentId) nameWaiting();
  }, [documentId]);
  const changes = usePageChanges(titleFrom ? body : null);
  const nameByLine = useEffectEvent(() => {
    if (byLine.current !== null && byLine.current !== name) byHand.current = true;
    if (!body || !titleFrom || byHand.current) return;
    const line = titleFrom(firstLineOf(body));
    if (!line || line === name) return;
    byLine.current = line;
    commitName(line, true);
  });
  useEffect(() => {
    if (!documentId || changes === 0) return;
    const still = setTimeout(nameByLine, NAME_AFTER_MS);
    return () => clearTimeout(still);
  }, [documentId, changes]);

  const heading =
    title ??
    (writing && canEdit ? (
      <Input
        key={`${name} ${titleRound}`}
        defaultValue={name}
        aria-label="Titel"
        placeholder="Ohne Titel"
        onFocus={() => (byHand.current = true)}
        onBlur={(event) => commitName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            if (event.key === 'Escape') {
              event.currentTarget.value = name;
              // Its typed text is dropped: the field starts again from the name.
              setTitleRound((round) => round + 1);
            }
            event.currentTarget.blur();
            // Named, on to its text (as Notion's title).
            if (event.key === 'Enter') {
              window.document
                .querySelector<HTMLElement>('.page-body[contenteditable="true"]')
                ?.focus();
            }
          }
        }}
        className="w-full min-w-0"
      />
    ) : (
      name || ' '
    ));

  const label = SYNC_LABEL[sync];
  // A Startseite without a file yet has nothing in its ⋯.
  const menu: MenuAction[] = node
    ? [
        {
          label: 'Herunterladen',
          icon: <DownloadSimpleIcon />,
          onSelect: () => ui.download([node]),
        },
        // An area's Startseite belongs to the area – emptied, never deleted; one of that name
        // among one's notes is a note.
        ...(cloudAccessAtLeast(node.access, 'edit') &&
        !(isHomePage(node.name) && node.areaId !== null && node.parentId === null)
          ? [
              {
                label: 'Löschen',
                icon: <TrashIcon />,
                tone: 'danger' as const,
                onSelect: () =>
                  ui.trash(
                    [node],
                    () =>
                      void navigate(barRow ?? routes.cloudNotes(workspace.id), { replace: true }),
                  ),
              },
            ]
          : []),
      ]
    : [];
  const actions = (
    <div className="flex items-center gap-3">
      {canEdit && label && <span className="text-sm text-muted-foreground">{label}</span>}
      {placeActions !== undefined
        ? placeActions
        : menu.length > 0 && (
            <BarActions>
              <ActionMenu label={`Aktionen für „${name || 'Seite'}“`} actions={menu} />
            </BarActions>
          )}
    </div>
  );

  const row = opened.error ? (
    rowStart
  ) : (
    <PageRow root={body} start={rowStart} tools={canEdit || !document ? setTools : undefined} />
  );
  const content =
    opened.data || pageId === null ? (
      <PageHostProvider value={host}>
        {/* Up by the sheet's own room above its first line (`page.css`). The outline over the
            room right of the sheet, outside the page's text (not searched with it). The text on
            the title's edge: the head's words stand 10px in (`CloudPage`), beside a list not. */}
        <div className="relative -mt-5 w-full">
          <div ref={setBody} className={cn('w-full', !beside && 'pl-2.5')}>
            <PageEditor
              opened={opened.data ?? null}
              label={docTitle}
              tools={tools}
              fresh={fresh}
              toolKey={toolKey ?? pageId ?? undefined}
              onTyped={onTyped}
              onSync={synced}
              onWriting={setWriting}
            />
          </div>
          <PageOutline root={body} />
        </div>
      </PageHostProvider>
    ) : status === 404 ? (
      <Empty
        icon={FileTextIcon}
        title="Seite nicht gefunden"
        message="Sie wurde gelöscht oder der Link stimmt nicht."
      />
    ) : status === 403 ? (
      <Empty
        icon={LockSimpleIcon}
        title="Kein Zugriff"
        message="Diese Seite ist nicht für dich freigegeben."
      />
    ) : opened.error ? (
      <LoadFailed message={opened.error.message} onRetry={() => void opened.refetch()} />
    ) : (
      <UiEmpty aria-busy>
        <Spinner />
      </UiEmpty>
    );

  if (beside)
    return (
      <PageBeside label={name || 'Neue Notiz'} title={heading} actions={actions} row={row}>
        {content}
      </PageBeside>
    );
  return (
    <CloudPage
      docTitle={docTitle ?? (name || 'Seite')}
      title={heading}
      subtitle={subtitle}
      {...(cover !== undefined && { cover })}
      lead={lead}
      crumbs={crumbs?.(name)}
      barRow={barRow}
      actions={actions}
      toolbar={row || undefined}
      tab={tab && { ...tab, waits: !!pageId && !document && !opened.error }}
      nodes={[]}
    >
      {() => content}
    </CloudPage>
  );
}

/**
 * A page in the right half beside its list, as Post's open mail: its title, its search and its ⋯ in
 * the first row, its tools under it, the sheet scrolling in itself.
 */
function PageBeside({
  label,
  title,
  actions,
  row,
  children,
}: {
  label: string;
  title: ReactNode;
  actions: ReactNode;
  row: ReactNode;
  children: ReactNode;
}) {
  const giveWay = useGiveWayToPanel();
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  return (
    <PathEndProvider value={searchSlot}>
      <section aria-label={label} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header style={giveWay.style} className={cn(PAGE_HEADER, 'pl-6', giveWay.className)}>
          <h2 className={cn(MAIL_SUBJECT, 'flex-1')}>{title}</h2>
          <div ref={setSearchSlot} className="flex min-w-0 items-center justify-end" />
          {actions}
        </header>
        {/* Its first tool's icon on the title's edge, 24px in: 10 of them its own (`PageRow`). */}
        <div style={giveWay.style} className={cn('mt-1 shrink-0 pl-3.5', giveWay.className)}>
          {row}
        </div>
        {/* Its 24px at the left are the grips' beside the blocks (`BlockHandle`). */}
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pt-1 pb-[calc(1.5rem+var(--app-foot))] pl-6">
          {children}
        </div>
      </section>
    </PathEndProvider>
  );
}
