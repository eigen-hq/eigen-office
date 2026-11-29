import { cloudAccessAtLeast } from '@slider/shared';
import { use, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useCloudNode, useDocument, useRenameCloudNode } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { PageEditor, PageHostProvider, type PageSyncState } from '@/features/pages';
import { Button, LoadingState, Menu, type MenuAction } from '@/ui';
import { useCloud } from '../hooks/useCloud';
import { FoldForPage } from '../lib/page-fold';
import { isHomePage, pageTitle } from '../lib/pages';
import { CloudPage, type Crumb } from './CloudPage';
import { Empty, LoadFailed } from './Empty';
import { useCloudPageHost, type PagePlace } from './PageLive';
import { PageRow } from './PageRow';

/*
 * A page open in Cloud: its title, „Bearbeiten“ right of it, the page under it in one column.
 * It opens to be read; „Bearbeiten“ makes the title and the page typable where they stand,
 * „Fertig“ (or Esc, ⌘↵) ends it – the page is the same picture either way. Who may not change
 * the file has no button. Its ⋯ downloads it (a page is no file among the files to fetch it
 * from) and deletes it – into „Papierkorb“, „Rückgängig“ in the toast. A place's Startseite is
 * not deleted: it is the place's, emptied in Bearbeiten.
 */

const SYNC_LABEL: Record<PageSyncState, string | null> = {
  saved: null,
  saving: null,
  offline: 'Offline',
  signedOut: 'Abgemeldet',
};

export interface PageScreenProps {
  pageId: string;
  place: Omit<PagePlace, 'selfId'>;
  crumbs?: (title: string) => Crumb[];
  barRow?: string;
  lead?: ReactNode;
  /** In the title's place (an area's views); the page's own title otherwise, renamed in it. */
  title?: ReactNode;
  docTitle?: string;
  /** Opened to be written in at once (a page just made). */
  editing?: boolean;
  /** An ask opened from the side bar's „Agenten“ (its arrival's key): in Bearbeiten again, its bar there. */
  askedAt?: string | null;
}

export function PageScreen({
  pageId,
  place,
  crumbs,
  barRow,
  lead,
  title,
  docTitle,
  editing: startEditing = false,
  askedAt = null,
}: PageScreenProps) {
  const ui = useCloud();
  const { workspace } = ui;
  const navigate = useNavigate();
  const opened = useDocument(pageId);
  const node = useCloudNode(workspace.id, pageId).data?.node;
  const rename = useRenameCloudNode(workspace.id);
  const host = useCloudPageHost({ ...place, selfId: pageId });
  const [editing, setEditing] = useState(startEditing);
  const [shownAsk, setShownAsk] = useState(askedAt);
  if (askedAt !== shownAsk) {
    setShownAsk(askedAt);
    if (askedAt) setEditing(true);
  }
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
  // The page's text, for the row's search.
  const [body, setBody] = useState<HTMLElement | null>(null);

  const document = opened.data?.document;
  const name = named ?? (document ? pageTitle(document.fileName) : '');
  const canEdit = document?.permissions.canEdit ?? false;
  const status = opened.error instanceof ApiError ? opened.error.status : 0;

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
    (editing && canEdit ? (
      <input
        key={name}
        defaultValue={name}
        aria-label="Titel"
        placeholder="Ohne Titel"
        className="w-full min-w-0 bg-transparent outline-none placeholder:text-fg-faint"
        onBlur={(event) => commitName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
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
  const menu: MenuAction[] = node
    ? [
        { label: 'Herunterladen', icon: 'download', onSelect: () => ui.download([node]) },
        ...(cloudAccessAtLeast(node.access, 'edit') && !isHomePage(node.name)
          ? [
              {
                label: 'Löschen',
                icon: 'delete',
                tone: 'danger' as const,
                onSelect: () =>
                  ui.trash([node], () => {
                    void navigate(barRow ?? routes.cloudPages(workspace.id), { replace: true });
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
    : [];
  const actions = (
    <div className="flex items-center gap-3">
      {canEdit && label && <span className="text-body text-fg-subtle">{label}</span>}
      {!canEdit ? null : editing ? (
        <Button variant="primary" size="sm" icon="check" onClick={() => setEditing(false)}>
          Fertig
        </Button>
      ) : (
        <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditing(true)}>
          Bearbeiten
        </Button>
      )}
      {menu.length > 0 && <Menu label={`Aktionen für „${name || 'Seite'}“`} actions={menu} />}
    </div>
  );

  return (
    <CloudPage
      docTitle={docTitle ?? (name || 'Seite')}
      title={heading}
      lead={lead}
      crumbs={crumbs?.(name)}
      barRow={barRow}
      actions={actions}
      toolbar={opened.error ? undefined : <PageRow root={body} />}
      nodes={[]}
    >
      {() =>
        opened.data ? (
          <PageHostProvider value={host}>
            <div ref={setBody} className="w-full pt-2">
              <PageEditor
                opened={opened.data}
                editing={editing && canEdit}
                onDone={() => setEditing(false)}
                onEdit={canEdit ? () => setEditing(true) : undefined}
                onSync={setSync}
              />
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
  );
}
