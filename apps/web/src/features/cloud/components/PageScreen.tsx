import { cloudAccessAtLeast } from '@slider/shared';
import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  cloudKeys,
  nameLeftPage,
  useCloudNode,
  useDocument,
  usePageCard,
  useRenameCloudNode,
} from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { PageEditor, PageHostProvider, type PageSyncState } from '@/features/pages';
import { useCloud } from '../hooks/useCloud';
import { usePageCover } from '../hooks/usePageCover';
import { FoldForPage } from '../lib/page-fold';
import { isHomePage, pageTitle } from '../lib/pages';
import { dropOpenNote, openNote, showOpenNote } from '../lib/open-note';
import { usePageChanges } from '../lib/page-watch';
import { isBlank, titleLineOf, topWordsOf } from '../lib/page-words';
import type { TabPlace } from '@/components/motion';
import { CloudPage, type Crumb, type HeadCover } from './CloudPage';
import { Empty, LoadFailed } from './Empty';
import { useCloudPageHost, type PagePlace } from './PageLive';
import { PageOutline } from './PageOutline';
import { PageRow } from './PageRow';
import { TitleInput } from '@/components/ui/title-input';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Spinner } from '@/components/ui/spinner';
import { Empty as UiEmpty } from '@/components/ui/empty';
import { DownloadSimpleIcon, FileTextIcon, LockSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * A page open in Cloud: its title, the row under it (the tools on the left, its search on the
 * right), the page under them in one column – its outline at its right where the room is wide
 * enough (`PageOutline`). It opens with the tool it was left with in this tab, the first time with
 * „Ansehen“ in hand – to be read; the
 * tool „Schreiben“ (or a drawing tool) makes the title and the page typable where they stand, Esc
 * or „Ansehen“ ends it – the page is the same picture either way, what changed is saved as it is
 * typed. A page just made opens with „Schreiben“ in hand. Who may only read gets no tools. Its ⋯
 * downloads it (a page is no file among the files to fetch it from) and deletes it – into
 * „Papierkorb“. A place's Startseite is not deleted: it is the place's,
 * emptied by hand.
 */

const SYNC_LABEL: Record<PageSyncState, string | null> = {
  saved: null,
  saving: null,
  offline: t('Offline'),
  signedOut: t('Abgemeldet'),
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
  /** The picture over the head: an area's Startseite's, a page's own, else its area's (`placeCover`). */
  cover?: HeadCover | null;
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
  /**
   * A note has no title of its own (the user, 2026-12-25: as OneNote's): it goes by its first
   * heading 1, without one by its first line, typed or written by hand (`titleLineOf`) – the title
   * for that line (empty: nothing stands on it), `null` for none.
   */
  titleFrom?: (line: string) => string | null;
  /** The note was renamed by hand: it keeps that name, whatever is written on it. */
  namedByHand?: boolean | undefined;
  /**
   * Beside its list („Notizen“) instead of a page of its own: where its tools go, in the
   * head over it.
   */
  beside?: HTMLElement | null;
}

/** How long its line stands still before the note is called by it. */
const NAME_AFTER_MS = 600;

/** What was typed is in the file by then (`page-live.ts`, `FLUSH_MS`): the list beside reads it. */
const LIST_AFTER_MS = 1200;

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
  titleFrom,
  namedByHand = false,
  beside = null,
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
  // Its own picture over its head – not under an area's title; a note beside its list has it in the
  // list's menu (`NoteList`).
  const ownHead = title === undefined && !beside;
  const card = usePageCard(workspace.id, ownHead ? pageId : null).data;
  const picture = usePageCover(pageId, card);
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
  const readListSoon = (then?: () => void) => {
    clearTimeout(listTimer.current);
    listTimer.current = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: cloudKeys.lists(workspace.id) }).then(then);
    }, LIST_AFTER_MS);
  };
  const synced = (state: PageSyncState) => {
    setSync(state);
    if (beside && state === 'saved') readListSoon();
  };
  const [named, setNamed] = useState<string | null>(null);
  // The page's text, for the row's search; the row's place for the tools.
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  // „Schreiben“ (or a drawing tool) in hand: the title typable too – as `PageEditor` says once open.
  const [writing, setWriting] = useState(fresh || pageId === null);
  // Written in here since it opened.
  const wrote = useRef(false);

  const document = opened.data?.document;
  const name = named ?? (document ? pageTitle(document.fileName) : '');
  // No file yet: only who may write there is shown it to type in (`PlaceHome`).
  const canEdit = pageId === null || (document?.permissions.canEdit ?? false);
  const status = opened.error instanceof ApiError ? opened.error.status : 0;

  /** `fromText`: by its first heading or line, not by hand – refused, nothing is said. */
  const commitName = (next: string, fromText = false) => {
    const clean = next.trim();
    if (!document || !clean || clean === pageTitle(document.fileName)) {
      setNamed(null);
      return;
    }
    const ending = document.fileName.slice(pageTitle(document.fileName).length) || '.md';
    setNamed(clean);
    rename.mutate(
      { id: document.id, name: `${clean}${ending}`, fromText },
      {
        // The page knows its name now: renamed in the list beside it, it shows that one.
        onSuccess: () => setNamed(null),
        onError: (error) => {
          setNamed(null);
          if (!fromText) host.notify(error.message, 'danger');
        },
      },
    );
  };
  const documentId = document?.id;
  /**
   * What its line calls it now – null: nothing new, named by hand, or only read here (that names
   * nothing).
   */
  const nameNow = () => {
    if (!body || !titleFrom || namedByHand || !canEdit || !wrote.current) return null;
    const said = titleLineOf(body);
    // Drawn on, but not read: it keeps its name.
    if (!said && !isBlank(body)) return null;
    const line = titleFrom(said);
    return line === name ? null : line;
  };
  // Beside its list its row says what is typed as it is typed (`open-note.ts`).
  const changes = usePageChanges(titleFrom ? body : null, () => {
    if (beside && body && pageId)
      showOpenNote({ id: pageId, name: nameNow(), words: topWordsOf(body) });
  });
  const nameByLine = useEffectEvent(() => {
    const line = nameNow();
    if (line) commitName(line, true);
  });
  useEffect(() => {
    if (writing) wrote.current = true;
  }, [writing]);
  useEffect(() => {
    if (!documentId || changes === 0) return;
    const still = setTimeout(nameByLine, NAME_AFTER_MS);
    return () => clearTimeout(still);
  }, [documentId, changes]);
  // The tab gone before that (reloaded, closed): the name goes with it.
  const leaving = useEffectEvent(() => {
    const line = nameNow()?.trim();
    if (document && line) nameLeftPage(document.id, `${line}.md`);
  });
  useEffect(() => {
    const leave = () => leaving();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);
  // Another one opened: the name typed just before is given, and its row says what was typed last
  // until the list has read it from the file.
  const left = useEffectEvent(() => {
    const said = pageId ? openNote(pageId) : undefined;
    if (!said) return;
    if (said.name && !namedByHand) commitName(said.name, true);
    readListSoon(() => dropOpenNote(said));
  });
  useEffect(() => () => left(), []);

  const heading =
    title ??
    (writing && canEdit && !titleFrom ? (
      <TitleInput
        key={name}
        defaultValue={name}
        aria-label={t('Titel')}
        placeholder={t('Ohne Titel')}
        onBlur={(event) => commitName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            // Its typed text is dropped.
            if (event.key === 'Escape') event.currentTarget.value = name;
            event.currentTarget.blur();
            // Named, on to its text (as Notion's title).
            if (event.key === 'Enter') {
              window.document
                .querySelector<HTMLElement>('.page-body[contenteditable="true"]')
                ?.focus();
            }
          }
        }}
      />
    ) : (
      name || ' '
    ));

  const label = SYNC_LABEL[sync];
  // A Startseite without a file yet has nothing in its ⋯.
  const menu: MenuAction[] = node
    ? [
        {
          label: t('Herunterladen'),
          icon: <DownloadSimpleIcon />,
          onSelect: () => ui.download([node]),
        },
        ...(ownHead ? picture.actions : []),
        // An area's Startseite belongs to the area – emptied, never deleted; one of that name
        // among one's notes is a note.
        ...(cloudAccessAtLeast(node.access, 'edit') &&
        !(isHomePage(node.name) && node.areaId !== null && node.parentId === null)
          ? [
              {
                label: t('Löschen'),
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
  const syncState = canEdit && label && (
    <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
  );
  const actions = (
    <div className="flex items-center gap-3">
      {syncState}
      {placeActions !== undefined
        ? placeActions
        : menu.length > 0 && (
            // On a phone too at the right of the first row, not beside the bar (the user, 2026-12-25).
            <ActionMenu
              label={t('Aktionen für „{{name}}“', { name: name || t('Seite') })}
              actions={menu}
            />
          )}
      {picture.picker}
    </div>
  );

  const toolsPlace = canEdit || !document ? setTools : undefined;
  const row = opened.error ? rowStart : <PageRow root={body} start={rowStart} tools={toolsPlace} />;
  const content =
    opened.data || pageId === null ? (
      <PageHostProvider value={host}>
        {/* Up by the sheet's own room above its first line (`page.css`). The outline over the
            room right of the sheet, outside the page's text (not searched with it). The text on
            the title's edge: the head's words stand 10px in (`CloudPage`). */}
        <div className="relative -mt-5 w-full">
          <div ref={setBody} className="w-full pl-2.5">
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
        title={t('Seite nicht gefunden')}
        message={t('Sie wurde gelöscht oder der Link stimmt nicht.')}
      />
    ) : status === 403 ? (
      <Empty
        icon={LockSimpleIcon}
        title={t('Kein Zugriff')}
        message={t('Diese Seite ist nicht für dich freigegeben.')}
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
      <PageBeside
        label={name || t('Neue Notiz')}
        status={syncState}
        tools={opened.error ? undefined : toolsPlace}
        head={beside}
      >
        {content}
      </PageBeside>
    );
  return (
    <CloudPage
      docTitle={docTitle ?? (name || t('Seite'))}
      title={heading}
      subtitle={subtitle}
      {...(cover !== undefined && { cover: (ownHead ? picture.preview : null) ?? cover })}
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
 * A note beside its list (the user, 2026-12-25: as OneNote's): no title over it – its tools in the
 * last row of the head over it (`head`), the sheet under them scrolling in itself. No search and no ⋯ of
 * its own: the list has both.
 */
function PageBeside({
  label,
  status,
  tools,
  head,
  children,
}: {
  label: string;
  status: ReactNode;
  tools: ((element: HTMLElement | null) => void) | undefined;
  head: HTMLElement;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {createPortal(
        <>
          {tools && (
            <div
              ref={tools}
              data-head-tools=""
              className="flex min-h-(--row-height) min-w-0 flex-1 pl-0.5"
            />
          )}
          {status}
        </>,
        head,
      )}
      {/* Its 24px at the left, out over the head's edge as a page's, are the grips' beside the blocks
          (`BlockHandle`). */}
      <div className="-ml-6 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pt-1 pb-[calc(1.5rem+var(--app-foot))] pl-6">
        {children}
      </div>
    </section>
  );
}
