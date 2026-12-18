import { cloudAccessAtLeast, type CloudNode } from '@slider/shared';
import { use, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useCloudNode, useDocument, useRenameCloudNode } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { PageEditor, PageHostProvider, type PageSyncState } from '@/features/pages';
import { useCloud } from '../hooks/useCloud';
import { usePageCover } from '../hooks/usePageCover';
import { FoldForPage } from '../lib/page-fold';
import { isHomePage, pageTitle } from '../lib/pages';
import { CloudPage, type Crumb } from './CloudPage';
import { Empty, LoadFailed } from './Empty';
import { useCloudPageHost, type PagePlace } from './PageLive';
import { PageOutline } from './PageOutline';
import { PageRow } from './PageRow';
import { Input } from '@/components/ui/input';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { LoadingState } from '@/components/loading-state';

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

export interface PageScreenProps {
  /** The page; `null` for a place's Startseite no one wrote yet (`onTyped` makes it). */
  pageId: string | null;
  place: Omit<PagePlace, 'selfId'>;
  crumbs?: (title: string) => Crumb[];
  barRow?: string;
  lead?: ReactNode;
  /** In the title's place (an area's views); the page's own title otherwise, renamed in it. */
  title?: ReactNode;
  docTitle?: string;
  /** Just made: the caret in it at once. */
  fresh?: boolean;
  /** What the tool it is left with is kept by (`PageEditor`); the page's file by default. */
  toolKey?: string;
  /** The page without a file typed in: what stands in it now, as Markdown (`PageEditor`). */
  onTyped?: (markdown: () => string) => void;
  /**
   * The page without a file made empty – for a „Hintergrundbild“ picked in its ⋯ before anything
   * is typed (`PlaceHome`); `null` when it was not made (said already).
   */
  onMake?: () => Promise<CloudNode | null>;
}

export function PageScreen({
  pageId,
  place,
  crumbs,
  barRow,
  lead,
  title,
  docTitle,
  fresh = false,
  toolKey,
  onTyped,
  onMake,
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
  // Its „Hintergrundbild“ behind the head – set in its ⋯ by who may write.
  const cover = usePageCover({
    pageId,
    node,
    canEdit: canEdit && (!!document || (pageId === null && !!onMake)),
    make: pageId === null ? onMake : undefined,
    notify: host.notify,
  });

  const commitName = (next: string) => {
    const clean = next.trim();
    if (!document || !clean || clean === pageTitle(document.fileName)) {
      setNamed(null);
      return;
    }
    const ending = /\.(md|markdown)$/i.exec(document.fileName)?.[0] ?? '.md';
    setNamed(clean);
    rename.mutate(
      { id: document.id, name: `${clean}${ending}` },
      {
        onError: (error) => {
          setNamed(null);
          host.notify(error.message, 'danger');
        },
      },
    );
  };

  const heading =
    title ??
    (writing && canEdit ? (
      <Input
        key={`${name} ${titleRound}`}
        defaultValue={name}
        aria-label="Titel"
        placeholder="Ohne Titel"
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
        // The heading itself, typed into: no box of its own, the heading's type.
        className="w-full min-w-0 h-auto rounded-none border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] leading-[inherit] shadow-none placeholder:text-fg-faint focus-visible:ring-0 md:text-[length:inherit] dark:bg-transparent"
      />
    ) : (
      name || ' '
    ));

  const label = SYNC_LABEL[sync];
  // A Startseite without a file yet has only its „Hintergrundbild“ to pick.
  const menu: MenuAction[] = [
    ...(node
      ? [
          { label: 'Herunterladen', icon: 'download', onSelect: () => ui.download([node]) },
          // An area's Startseite belongs to the area – emptied, never deleted; one of that name
          // among one's notes is a note.
          ...(cloudAccessAtLeast(node.access, 'edit') &&
          !(isHomePage(node.name) && node.areaId !== null && node.parentId === null)
            ? [
                {
                  label: 'Löschen',
                  icon: 'delete',
                  tone: 'danger' as const,
                  onSelect: () =>
                    ui.trash([node], () => {
                      void navigate(barRow ?? routes.cloudNotes(workspace.id), { replace: true });
                      // Gone from where one lands: said, with the way back.
                      ui.notify(`„${pageTitle(node.name)}“ gelöscht`, 'neutral', {
                        label: 'Rückgängig',
                        run: () => ui.restore([node]),
                      });
                    }),
                },
              ]
            : []),
        ]
      : []),
    ...cover.actions,
  ];
  const actions = (
    <div className="flex items-center gap-3">
      {canEdit && label && <span className="text-body text-fg-subtle">{label}</span>}
      {menu.length > 0 && <ActionMenu label={`Aktionen für „${name || 'Seite'}“`} actions={menu} />}
    </div>
  );

  return (
    <>
      {/* Its file picker and question – outside the head, whose words stand light on a picture. */}
      {cover.extra}
      <CloudPage
        docTitle={docTitle ?? (name || 'Seite')}
        title={heading}
        lead={lead}
        crumbs={crumbs?.(name)}
        barRow={barRow}
        actions={actions}
        cover={cover.cover}
        coverPanel={cover.panel}
        toolbar={
          opened.error ? undefined : (
            <PageRow root={body} tools={canEdit || !document ? setTools : undefined} />
          )
        }
        nodes={[]}
      >
        {() =>
          opened.data || pageId === null ? (
            <PageHostProvider value={host}>
              {/* Up by the sheet's own room above its first line (`page.css`). The outline over the
                room right of the sheet, outside the page's text (not searched with it). */}
              <div className="relative -mt-5 w-full">
                <div ref={setBody} className="w-full">
                  <PageEditor
                    opened={opened.data ?? null}
                    label={docTitle}
                    tools={tools}
                    fresh={fresh}
                    toolKey={toolKey ?? pageId ?? undefined}
                    onTyped={onTyped}
                    onSync={setSync}
                    onWriting={setWriting}
                    onFront={cover.onFront}
                  />
                </div>
                <PageOutline root={body} />
              </div>
            </PageHostProvider>
          ) : status === 404 ? (
            <Empty
              icon="article"
              title="Seite nicht gefunden"
              message="Sie wurde gelöscht oder der Link stimmt nicht."
            />
          ) : status === 403 ? (
            <Empty
              icon="lock"
              title="Kein Zugriff"
              message="Diese Seite ist nicht für dich freigegeben."
            />
          ) : opened.error ? (
            <LoadFailed message={opened.error.message} onRetry={() => void opened.refetch()} />
          ) : (
            <LoadingState />
          )
        }
      </CloudPage>
    </>
  );
}
