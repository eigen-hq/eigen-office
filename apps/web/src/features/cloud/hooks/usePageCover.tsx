import {
  CLOUD_INLINE_IMAGES,
  CLOUD_INLINE_VIDEO,
  cloudExtension,
  stockPhotoUrl,
} from '@slider/shared';
import type { CloudNode, PhotoProvider, StockPhoto } from '@slider/shared';
import {
  isSharedHead,
  readCover,
  type HeadCovers,
  type HeadKey,
  type PageCover,
  type SetPageCoverInput,
} from '@slider/shared/page';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  documentToolsQuery,
  headCoversKey,
  pageCoverFileUrl,
  setHeadCover,
  setPageCover,
  useCloudList,
  useDocumentTools,
  useHeadCovers,
  type CoverPhotosAt,
} from '@/lib/api';
import { accountHeader, api } from '@/lib/api-client';
import {
  PageCoverCredit,
  PageCoverMedia,
  PageCoverMover,
  PageCoverPhotos,
} from '../components/PageCover';
import { isHomePage } from '../lib/pages';
import { sendFile, type UploadTarget } from '../lib/upload';
import { useCloud } from './useCloud';
import { FileTrigger } from '@/components/ui/file-trigger';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type MenuAction } from '@/components/action-menu';

/*
 * A „Hintergrundbild“ behind a page's head: a photo of the workspace's photo service, a picture or
 * video of one's own (the picked file shown from the browser while it goes up), how a video plays,
 * which part of it shows, none. Its ⋯ has the actions; the photo search opens in the page. Kept in
 * a page's file (`usePageCover`: its front matter, `PageEditor` › `onFront`) – a place's Startseite
 * without a file yet has them too, picking one makes it first –, or by the head of a page without
 * a file (`useHeadCover`: the workspace's for everyone, one's own one's own).
 */

/**
 * Over the picture the head's words and tools are light, whichever theme: its colour tokens set
 * anew for what stands on it (panels opened from there lie outside it, in their own colours).
 */
export const ON_COVER: CSSProperties = {
  ['--color-fg' as string]: 'rgb(255 255 255 / 0.96)',
  ['--color-fg-muted' as string]: 'rgb(255 255 255 / 0.82)',
  ['--color-fg-subtle' as string]: 'rgb(255 255 255 / 0.72)',
  ['--color-fg-faint' as string]: 'rgb(255 255 255 / 0.5)',
  ['--color-hover' as string]: 'rgb(255 255 255 / 0.16)',
  ['--color-selected' as string]: 'rgb(255 255 255 / 0.2)',
  // The tools' pill a dark glass on it, in either theme.
  ['--color-glass' as string]: 'rgb(20 20 20 / 0.32)',
  ['--color-glass-hover' as string]: 'rgb(40 40 40 / 0.45)',
  // The pills of choices (`SegmentedControl`) and buttons too: else light in the light theme.
  ['--color-glass-control' as string]: 'rgb(20 20 20 / 0.32)',
  ['--color-hairline' as string]: 'rgb(255 255 255 / 0.14)',
  ['--color-hairline-strong' as string]: 'rgb(255 255 255 / 0.22)',
  textShadow: '0 1px 12px rgb(0 0 0 / 0.35)',
};

/** A page's cover as its file has it – a place's Startseite's, behind its other views too. */
const fileCoverKey = (pageId: string) => ['cloud', 'page-cover', pageId] as const;

/**
 * A page's cover read from its file – as its editor has it once open (`usePageCover`'s `onFront`
 * sets the same): a place's Startseite's behind its views, an open note's behind the notes' column.
 */
export function useFileCover(pageId: string | null | undefined) {
  return useQuery({
    queryKey: fileCoverKey(pageId ?? ''),
    queryFn: async () => {
      const response = await fetch(pageCoverFileUrl(pageId!), {
        credentials: 'same-origin',
        cache: 'no-cache',
        headers: accountHeader(),
      });
      return response.ok ? readCover((await response.text()).split(/\r?\n/)) : null;
    },
    enabled: Boolean(pageId),
  });
}

/** Same cover (the one kept, and the one shown meanwhile). */
const same = (a: PageCover | null, b: PageCover | null) => JSON.stringify(a) === JSON.stringify(b);

/** Stands for the picked file until it is up. */
const PICKED = 'picked';

const isVideo = (file: File) =>
  file.type.startsWith('video/') || CLOUD_INLINE_VIDEO.has(cloudExtension(file.name));
const isPicture = (file: File) =>
  file.type.startsWith('image/') || CLOUD_INLINE_IMAGES.has(cloudExtension(file.name));

/** Where a cover is kept – a page's file or a head – and what it needs from there. */
interface CoverStore {
  /** Which cover: another one leaves nothing of what was under way for the last. */
  key: string | null;
  /** As it is kept. */
  kept: PageCover | null;
  canEdit: boolean;
  /** Its workspace's photo service; `undefined`: asked once one is picked (a page not made yet). */
  photoSource: PhotoProvider | null | undefined;
  /** Where the photo search looks (`null`: not yet – a page not made). */
  photosAt: CoverPhotosAt | null;
  /** Ready to be set: the key it is set on, where one's own picture goes, and its `of`. */
  ready: () => Promise<{
    key: string;
    workspaceId: string;
    target: UploadTarget;
    of: string;
  } | null>;
  /** Not known before (a page just made): whether its workspace has a photo service. */
  findPhotos?: (key: string) => Promise<boolean>;
  /** Set; what is kept now. */
  write: (key: string, ask: SetPageCoverInput) => Promise<PageCover | null>;
  /** The question before it goes. */
  deleting: string;
  notify: (text: string, tone?: 'neutral' | 'danger') => void;
}

/** The menu, picker, question, search and picture of a cover, wherever it is kept. */
function useCoverControls(store: CoverStore) {
  const { key, kept, canEdit, notify } = store;
  // The one shown meanwhile, until it is kept the same.
  const [shown, setShown] = useState<PageCover | null | undefined>(undefined);
  // The picked file shown from the browser, for as long as it is the cover.
  const [local, setLocal] = useState<{ fileId: string; url: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // „Ausschnitt verschieben“ under way, the part shown while dragged, the picture's height to width.
  const [moving, setMoving] = useState(false);
  const [dragY, setDragY] = useState<number | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  // Another cover in the same screen (an open note's column): nothing of the last one stays. The
  // one made for this one (a page from none) is the same: what is under way goes on.
  const [forKey, setForKey] = useState(key);
  if (forKey !== key && forKey === null) setForKey(key);
  else if (forKey !== key) {
    setForKey(key);
    setShown(undefined);
    setLocal(null);
    setSearching(false);
    setDeleting(false);
    setMoving(false);
    setDragY(null);
    setRatio(null);
  }
  if (shown !== undefined && same(shown, kept)) setShown(undefined);
  const input = useRef<HTMLInputElement>(null);
  // The cover now shown: an upload that ends after a switch sets its own, not this one.
  const onKey = useRef(key);
  useEffect(() => {
    onKey.current = key;
  });
  const cover = shown === undefined ? kept : shown;

  const set = async (next: PageCover | null, ask: SetPageCoverInput, at = key) => {
    if (!at) return;
    const before = cover;
    setShown(next);
    try {
      const written = await store.write(at, ask);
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

  // „Hintergrundbild suchen“: the photo service known, or asked once it is ready (a page made).
  const search = async () => {
    if (store.photoSource !== undefined) {
      setSearching(true);
      return;
    }
    const place = await store.ready();
    if (!place) return;
    if (await store.findPhotos?.(place.key)) setSearching(true);
    else notify('Für diesen Workspace ist kein Foto-Dienst verbunden.', 'danger');
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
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
    // Still on its cover: the one set on, or – made here from none – none yet as it is read.
    let at = key;
    const here = () => onKey.current === at || (key === null && onKey.current === null);
    try {
      const place = await store.ready();
      // Not ready (said already): as before.
      if (!place) {
        setShown((meanwhile) => (meanwhile === picked ? before : meanwhile));
        setLocal(null);
        URL.revokeObjectURL(url);
        return;
      }
      at = place.key;
      // Its own (not among the files): where it is kept says where.
      const { node: up } = await sendFile(
        { workspaceId: place.workspaceId, file, ...place.target, keepBoth: true, app: 'pages' },
        () => {},
        new AbortController().signal,
      );
      const ask = { fileId: up.id, ...(motion && { motion }) };
      if (!here()) {
        URL.revokeObjectURL(url);
        await store.write(at, ask).catch(() => {});
        return;
      }
      setLocal({ fileId: up.id, url });
      // As the server writes it (`of`: put up for this one), so what is kept matches it.
      const written = await set(
        video
          ? { fileId: up.id, video: true, motion: motion ?? 'loop', of: place.of }
          : { fileId: up.id, of: place.of },
        ask,
        at,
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
  const actions: MenuAction[] = canEdit
    ? [
        {
          label: cover ? 'Anderes Hintergrundbild …' : 'Hintergrundbild hochladen …',
          icon: 'image',
          divider: true,
          onSelect: () => input.current?.click(),
        },
        // Not known yet (a page not made): its workspace's photo service is asked once picked.
        ...(store.photoSource !== null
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
                    onSelect: () => void set({ ...video, motion: 'bounce' }, { motion: 'bounce' }),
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
      {/* Opened from the menu's „Hintergrundbild hochladen …“ (`input`). */}
      <FileTrigger
        ref={input}
        accept={['image/*', 'video/*']}
        onFiles={([file]) => void upload(file)}
      />
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title="Hintergrundbild löschen?"
          description={store.deleting}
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
    searching && store.photosAt && store.photoSource ? (
      <Suspense fallback={null}>
        <PageCoverPhotos
          at={store.photosAt}
          source={store.photoSource}
          take={takePhoto}
          onClose={() => setSearching(false)}
          onError={(message) => notify(message, 'danger')}
        />
      </Suspense>
    ) : null;

  return {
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
                  // Shown as dropped until it is kept the same.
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

/** A page's „Hintergrundbild“ (`PageScreen`): kept in its file's front matter. */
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
  // As the file has it.
  const [front, setFront] = useState<PageCover | null>(null);
  const [forPage, setForPage] = useState(pageId);
  if (forPage !== pageId) {
    setForPage(pageId);
    // The file made for this one (from none) is the same page: it says the same.
    if (forPage !== null) setFront(null);
  }
  const tools = useDocumentTools(pageId ?? '', canEdit && pageId !== null).data;
  const onFront = (lines: readonly string[]) => {
    const now = readCover(lines);
    setFront(now);
    // The place's other views show it at once (`usePlaceCover`).
    if (pageId) queryClient.setQueryData(fileCoverKey(pageId), now);
  };
  // The page to set it on, and where its own picture goes beside it: made first if it has no file.
  const ensure = async (): Promise<CloudNode | null> => {
    if (pageId) return node ?? null;
    return make ? make() : null;
  };
  const controls = useCoverControls({
    key: pageId,
    kept: front,
    canEdit: canEdit && Boolean(pageId || make),
    photoSource: pageId ? (tools ? tools.photoSource : null) : undefined,
    photosAt: pageId ? { pageId } : null,
    ready: async () => {
      const page = await ensure();
      if (!page) return null;
      // Beside the page, the page's own (not among the files): a copy of the page keeps it.
      return {
        key: page.id,
        workspaceId: page.workspaceId,
        target: {
          ...(page.parentId ? { parentId: page.parentId } : {}),
          ...(page.areaId ? { areaId: page.areaId } : {}),
        },
        of: page.id,
      };
    },
    // Without a file its workspace's photo service is asked once one is picked.
    findPhotos: async (id) =>
      Boolean(
        (await queryClient.fetchQuery(documentToolsQuery(id)).catch(() => null))?.stockPhotos,
      ),
    write: async (id, ask) => (await setPageCover(id, ask)).cover,
    deleting: 'Über der Seite steht dann wieder nur ihr Titel.',
    notify,
  });
  return { onFront, ...controls };
}

/**
 * The „Hintergrundbild“ of a Cloud page without a file of its own, by its head (`HeadKey`): the
 * workspace's pages one for everyone in it, set by who may edit there – one's own picture goes
 * into the workspace's own area so all see it –; one's own pages and each of one's mailboxes one's
 * own, its picture among one's own (`null`: none here). `place`: the workspace, its own area
 * (where a shared picture goes) and the app's toasts – Cloud's or Sender's, both show it.
 */
export function useHeadCover(
  head: HeadKey | null,
  place: { workspaceId: string; rootAreaId?: string; notify: CoverStore['notify'] },
) {
  const queryClient = useQueryClient();
  const { workspaceId, rootAreaId } = place;
  const heads = useHeadCovers(workspaceId, head !== null);
  const shared = head !== null && isSharedHead(head);
  return useCoverControls({
    key: head,
    kept: (head && heads.data?.covers[head]) ?? null,
    canEdit: head !== null && heads.data !== undefined && (!shared || heads.data.canEditShared),
    photoSource: heads.data?.photoSource ?? null,
    photosAt: { workspaceId },
    ready: async () => {
      if (!head || (shared && !rootAreaId)) return null;
      return {
        key: head,
        workspaceId,
        target: shared && rootAreaId ? { areaId: rootAreaId } : {},
        of: `head:${head}`,
      };
    },
    write: async (at, ask) => {
      const { cover } = await setHeadCover(workspaceId, at as HeadKey, ask);
      queryClient.setQueryData<HeadCovers>(headCoversKey(workspaceId), (data) => {
        if (!data) return data;
        const covers = { ...data.covers };
        if (cover) covers[at as HeadKey] = cover;
        else delete covers[at as HeadKey];
        return { ...data, covers };
      });
      return cover;
    },
    deleting: shared
      ? 'Über der Seite steht dann für alle wieder nur ihr Titel.'
      : 'Über der Seite steht dann wieder nur ihr Titel.',
    notify: place.notify,
  });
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
  const read = useFileCover(home?.id);
  const cover = home ? (read.data ?? null) : null;
  return cover
    ? {
        media: <PageCoverMedia cover={cover} />,
        credit: 'credit' in cover ? <PageCoverCredit cover={cover} /> : undefined,
        style: ON_COVER,
      }
    : null;
}
