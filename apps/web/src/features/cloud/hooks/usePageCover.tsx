import {
  CLOUD_INLINE_IMAGES,
  CLOUD_INLINE_VIDEO,
  cloudExtension,
  stockPhotoUrl,
} from '@slider/shared';
import type { CloudNode, StockPhoto } from '@slider/shared';
import { readCover, type PageCover, type SetPageCoverInput } from '@slider/shared/page';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  documentToolsQuery,
  pageCoverFileUrl,
  setPageCover,
  useCloudList,
  useDocumentTools,
} from '@/lib/api';
import { accountHeader, api } from '@/lib/api-client';
import { ConfirmDialog, type MenuAction } from '@/ui';
import {
  PageCoverCredit,
  PageCoverMedia,
  PageCoverMover,
  PageCoverPhotos,
} from '../components/PageCover';
import { isHomePage } from '../lib/pages';
import { sendFile } from '../lib/upload';
import { useCloud } from './useCloud';

/*
 * A page's „Hintergrundbild“ (`PageScreen`): what stands in its file's front matter
 * (`PageEditor` › `onFront`), shown at once as it is changed here – a photo of the workspace's
 * photo service, a picture or video of one's own (the picked file shown from the browser while it
 * goes up), how a video plays, none. Its ⋯ has the actions; the photo search opens in the page.
 * A place's Startseite without a file yet (`make`) has them too: picking one makes it first.
 */

/**
 * Over the picture the head's words and tools are light, whichever theme: its colour tokens set
 * anew for what stands on it (panels opened from there lie outside it, in their own colours).
 */
const ON_COVER: CSSProperties = {
  ['--color-fg' as string]: 'rgb(255 255 255 / 0.96)',
  ['--color-fg-muted' as string]: 'rgb(255 255 255 / 0.82)',
  ['--color-fg-subtle' as string]: 'rgb(255 255 255 / 0.72)',
  ['--color-fg-faint' as string]: 'rgb(255 255 255 / 0.5)',
  ['--color-hover' as string]: 'rgb(255 255 255 / 0.16)',
  ['--color-selected' as string]: 'rgb(255 255 255 / 0.2)',
  // The tools' pill a dark glass on it, in either theme.
  ['--color-glass' as string]: 'rgb(20 20 20 / 0.32)',
  ['--color-glass-hover' as string]: 'rgb(40 40 40 / 0.45)',
  ['--color-hairline' as string]: 'rgb(255 255 255 / 0.14)',
  ['--color-hairline-strong' as string]: 'rgb(255 255 255 / 0.22)',
  textShadow: '0 1px 12px rgb(0 0 0 / 0.35)',
};

/** A page's cover as its file has it – a place's Startseite's, behind its other views too. */
const fileCoverKey = (pageId: string) => ['cloud', 'page-cover', pageId] as const;

/** Same cover (the file's, and the one shown meanwhile). */
const same = (a: PageCover | null, b: PageCover | null) => JSON.stringify(a) === JSON.stringify(b);

/** Stands for the picked file until it is up. */
const PICKED = 'picked';

const isVideo = (file: File) =>
  file.type.startsWith('video/') || CLOUD_INLINE_VIDEO.has(cloudExtension(file.name));
const isPicture = (file: File) =>
  file.type.startsWith('image/') || CLOUD_INLINE_IMAGES.has(cloudExtension(file.name));

export function usePageCover({
  pageId,
  node,
  canEdit,
  make,
  notify,
}: {
  pageId: string | null;
  node: CloudNode | undefined;
  canEdit: boolean;
  /** The page without a file made, empty (`null`: not made, said already). */
  make?: () => Promise<CloudNode | null>;
  notify: (text: string, tone?: 'neutral' | 'danger') => void;
}) {
  const queryClient = useQueryClient();
  // As the file has it; and the one shown meanwhile, until the file says the same.
  const [front, setFront] = useState<PageCover | null>(null);
  const [shown, setShown] = useState<PageCover | null | undefined>(undefined);
  // The picked file shown from the browser, for as long as it is the cover.
  const [local, setLocal] = useState<{ fileId: string; url: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // „Ausschnitt verschieben“ under way, the part shown while dragged, the picture's height to width.
  const [moving, setMoving] = useState(false);
  const [dragY, setDragY] = useState<number | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  // Another page in the same screen (an open note's column): nothing of the last one stays. The
  // file made for this one (from none) is the same page: what is under way goes on.
  const [forPage, setForPage] = useState(pageId);
  if (forPage !== pageId && forPage === null) setForPage(pageId);
  else if (forPage !== pageId) {
    setForPage(pageId);
    setFront(null);
    setShown(undefined);
    setLocal(null);
    setSearching(false);
    setDeleting(false);
    setMoving(false);
    setDragY(null);
    setRatio(null);
  }
  const input = useRef<HTMLInputElement>(null);
  // The page now shown: an upload that ends after a switch sets its own page, not this one.
  const onPage = useRef(pageId);
  useEffect(() => {
    onPage.current = pageId;
  });
  const tools = useDocumentTools(pageId ?? '', canEdit && pageId !== null).data;
  const cover = shown === undefined ? front : shown;

  const onFront = (lines: readonly string[]) => {
    const now = readCover(lines);
    setFront(now);
    // The place's other views show it at once (`usePlaceCover`).
    if (pageId) queryClient.setQueryData(fileCoverKey(pageId), now);
    setShown((meanwhile) =>
      meanwhile !== undefined && same(meanwhile, now) ? undefined : meanwhile,
    );
  };

  // The page to set it on, and where its own picture goes beside it: made first if it has no file.
  const ensure = async (): Promise<CloudNode | null> => {
    if (pageId) return node ?? null;
    return make ? make() : null;
  };

  const set = async (next: PageCover | null, ask: SetPageCoverInput, id = pageId) => {
    if (!id) return;
    const before = cover;
    setShown(next);
    try {
      const { cover: written } = await setPageCover(id, ask);
      setShown((meanwhile) => (meanwhile === next ? written : meanwhile));
      return written;
    } catch (error) {
      setShown((meanwhile) => (meanwhile === next ? before : meanwhile));
      notify(
        error instanceof Error ? error.message : 'Das Hintergrundbild ließ sich nicht setzen.',
        'danger',
      );
      return undefined;
    }
  };

  const takePhoto = async (photo: StockPhoto) => {
    setSearching(false);
    await set({ url: stockPhotoUrl(photo, 2400), credit: photo.credit }, { photoId: photo.id });
  };

  // „Hintergrundbild suchen“: the photo service is the page's workspace's, read once it has a file.
  const search = async () => {
    if (pageId) {
      setSearching(true);
      return;
    }
    const page = await ensure();
    if (!page) return;
    const found = await queryClient.fetchQuery(documentToolsQuery(page.id)).catch(() => null);
    if (found?.stockPhotos) setSearching(true);
    else notify('Für diesen Workspace ist kein Foto-Dienst verbunden.', 'danger');
  };

  const upload = async (file: File | undefined) => {
    if (!file || (pageId ? !node : !make)) return;
    const video = isVideo(file);
    if (!video && !isPicture(file)) {
      notify('Als Hintergrundbild geht ein Bild oder ein Video.', 'danger');
      return;
    }
    const url = URL.createObjectURL(file);
    const motion = cover && 'fileId' in cover && cover.video ? cover.motion : undefined;
    const picked: PageCover = video
      ? { fileId: PICKED, video: true, motion: motion ?? 'loop' }
      : { fileId: PICKED };
    setLocal({ fileId: PICKED, url });
    const before = cover;
    setShown(picked);
    // Still on its page: the one set on, or – made here from none – none yet as it is read.
    let id = pageId;
    const here = () => onPage.current === id || (pageId === null && onPage.current === null);
    try {
      const page = await ensure();
      // Not made (said already): as before.
      if (!page) {
        setShown((meanwhile) => (meanwhile === picked ? before : meanwhile));
        setLocal(null);
        URL.revokeObjectURL(url);
        return;
      }
      id = page.id;
      // Beside the page, the page's own (not among the files): a copy of the page keeps it.
      const { node: up } = await sendFile(
        {
          workspaceId: page.workspaceId,
          file,
          ...(page.parentId ? { parentId: page.parentId } : {}),
          ...(page.areaId ? { areaId: page.areaId } : {}),
          keepBoth: true,
          app: 'pages',
        },
        () => {},
        new AbortController().signal,
      );
      const ask = { fileId: up.id, ...(motion && { motion }) };
      if (!here()) {
        URL.revokeObjectURL(url);
        await setPageCover(id, ask).catch(() => {});
        return;
      }
      setLocal({ fileId: up.id, url });
      // As the server writes it (`of`: put up for this page), so the file's word matches it.
      const written = await set(
        video
          ? { fileId: up.id, video: true, motion: motion ?? 'loop', of: id }
          : { fileId: up.id, of: id },
        ask,
        id,
      );
      // Not taken (said already): the file put up for it goes again.
      if (written === undefined) {
        setLocal(null);
        URL.revokeObjectURL(url);
        void api.post('/cloud/nodes/trash', { ids: [up.id] }).catch(() => {});
      }
    } catch (error) {
      if (!here()) return;
      setShown((meanwhile) => (meanwhile === picked ? before : meanwhile));
      setLocal(null);
      URL.revokeObjectURL(url);
      notify(error instanceof Error ? error.message : 'Das Hochladen ging nicht.', 'danger');
    }
  };

  const video = cover && 'fileId' in cover && cover.video ? cover : null;
  const actions: MenuAction[] =
    canEdit && (pageId || make)
      ? [
          {
            label: cover ? 'Anderes Hintergrundbild …' : 'Hintergrundbild hochladen …',
            icon: 'image',
            divider: true,
            onSelect: () => input.current?.click(),
          },
          // Without a file its workspace's photo service is asked once one is picked.
          ...(tools?.stockPhotos || !pageId
            ? [
                {
                  label: 'Hintergrundbild suchen',
                  icon: 'search' as const,
                  onSelect: () => void search(),
                },
              ]
            : []),
          ...(cover
            ? [
                {
                  label: 'Ausschnitt verschieben',
                  icon: 'crop' as const,
                  onSelect: () => setMoving(true),
                },
              ]
            : []),
          ...(video
            ? [
                video.motion === 'bounce'
                  ? {
                      label: 'Video in Schleife',
                      icon: 'repeat' as const,
                      onSelect: () => void set({ ...video, motion: 'loop' }, { motion: 'loop' }),
                    }
                  : {
                      label: 'Video vor und zurück',
                      icon: 'sync' as const,
                      onSelect: () =>
                        void set({ ...video, motion: 'bounce' }, { motion: 'bounce' }),
                    },
              ]
            : []),
          ...(cover
            ? [
                {
                  label: 'Hintergrundbild löschen',
                  icon: 'delete' as const,
                  tone: 'danger' as const,
                  onSelect: () => setDeleting(true),
                },
              ]
            : []),
        ]
      : [];

  const src = cover && 'fileId' in cover && local?.fileId === cover.fileId ? local.url : undefined;

  const extra: ReactNode = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void upload(file);
        }}
      />
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title="Hintergrundbild löschen?"
          description="Über der Seite steht dann wieder nur ihr Titel."
          confirmLabel="Löschen"
          confirmIcon="delete"
          onConfirm={() => {
            setDeleting(false);
            void set(null, { remove: true });
          }}
        />
      )}
    </>
  );

  const panel: ReactNode =
    searching && pageId && tools?.photoSource ? (
      <Suspense fallback={null}>
        <PageCoverPhotos
          pageId={pageId}
          source={tools.photoSource}
          take={takePhoto}
          onClose={() => setSearching(false)}
          onError={(message) => notify(message, 'danger')}
        />
      </Suspense>
    ) : null;

  return {
    onFront,
    actions,
    extra,
    panel,
    cover: cover
      ? {
          media: (
            <PageCoverMedia cover={cover} src={src} y={dragY ?? undefined} onRatio={setRatio} />
          ),
          over:
            moving && canEdit ? (
              <PageCoverMover
                y={dragY ?? cover.y ?? 50}
                ratio={ratio}
                onMove={setDragY}
                onDrop={(y) => {
                  // Shown as dropped until the file says the same.
                  setDragY(null);
                  void set({ ...cover, y }, { y });
                }}
                onDone={() => setMoving(false)}
              />
            ) : undefined,
          credit: 'credit' in cover ? <PageCoverCredit cover={cover} /> : undefined,
          style: ON_COVER,
        }
      : null,
  };
}

/**
 * The „Hintergrundbild“ of an area's Startseite behind the head of its other views too – Dateien,
 * Chat, Aufgaben, Agenten, Bereiche – as one place (the user, 2026-12-15: „es soll bei allen das
 * Bild des bereichs da sein“). Read from the file's front matter, only shown there: it is set and
 * moved on the Startseite.
 */
export function usePlaceCover(areaId: string | null | undefined) {
  const { workspace } = useCloud();
  // The list the Startseite reads (`AreaHome`): known already when one comes from it.
  const list = useCloudList(
    workspace.id,
    { scope: 'folder', area: areaId ?? '', app: 'pages' },
    Boolean(areaId),
  );
  const home = list.data?.nodes.find((node) => node.kind === 'file' && isHomePage(node.name));
  const read = useQuery({
    queryKey: fileCoverKey(home?.id ?? ''),
    queryFn: async () => {
      const response = await fetch(pageCoverFileUrl(home!.id), {
        credentials: 'same-origin',
        cache: 'no-cache',
        headers: accountHeader(),
      });
      return response.ok ? readCover((await response.text()).split(/\r?\n/)) : null;
    },
    enabled: Boolean(home),
  });
  const cover = home ? (read.data ?? null) : null;
  return cover
    ? {
        media: <PageCoverMedia cover={cover} />,
        credit: 'credit' in cover ? <PageCoverCredit cover={cover} /> : undefined,
        style: ON_COVER,
      }
    : null;
}
