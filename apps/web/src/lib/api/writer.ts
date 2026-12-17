import {
  API_PREFIX,
  type WriterAiAsk,
  type WriterOpened,
  type WriterTools,
  type StockSearch,
} from '@slider/shared';
import type { HeadCovers, HeadKey, PageCover, SetPageCoverInput } from '@slider/shared/page';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { photoParams, usePhotoPages } from './photo-pages';
import { useEffect } from 'react';
import { api } from '../api-client';

/**
 * Writer – text documents. A document is a file in Cloud: its list, its text and its comments
 * are read here; renaming, deleting and restoring it are Cloud's own calls with its id, and
 * both apps' lists follow.
 */

export type DocumentScope = 'all' | 'trash';

export const writerKeys = {
  all: (workspaceId: string) => ['writer', workspaceId] as const,
  list: (workspaceId: string, scope: DocumentScope) => ['writer', workspaceId, scope] as const,
  document: (documentId: string) => ['writer-document', documentId] as const,
  comments: (documentId: string) => ['writer-comments', documentId] as const,
  aiProposals: (documentId: string) => ['writer-ai', documentId] as const,
  /** One's own asks across the workspace's documents (the side bar's „Agenten“). */
  asks: (workspaceId: string) => ['writer-ai-asks', workspaceId] as const,
};
const documentPath = (documentId: string) => `/documents/${encodeURIComponent(documentId)}`;

/** The document with its text, read anew each time it is opened. */
export const fetchDocument = (documentId: string) =>
  api.get<WriterOpened>(documentPath(documentId));

export const useDocument = (documentId: string | null) =>
  useQuery({
    queryKey: writerKeys.document(documentId ?? ''),
    queryFn: () => fetchDocument(documentId ?? ''),
    // None yet (a place's Startseite not written): nothing to read.
    enabled: Boolean(documentId),
    // What is typed lives in the editor; the server's answer is the start, not a rival.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

/** Where a „Hintergrundbild“ is looked for: a page's workspace, or one's own (a head's). */
export type CoverPhotosAt = { pageId: string } | { workspaceId: string };

/** Photos of the workspace's photo service for a search, as for a slide; empty: at random. */
export const useCoverPhotos = (at: CoverPhotosAt, query: string) =>
  usePhotoPages(
    [
      ...('pageId' in at ? ['documents', at.pageId] : ['workspaces', at.workspaceId, 'heads']),
      'stock',
      query.trim().toLowerCase(),
    ],
    query,
    (page) =>
      api.get<StockSearch>(
        'pageId' in at
          ? `${documentPath(at.pageId)}/stock/photos?${photoParams(query, page)}`
          : `/workspaces/${encodeURIComponent(at.workspaceId)}/heads/photos?${photoParams(query, page)}`,
      ),
  );

/** The pictures behind the heads of Cloud's pages without a file (`HeadKey`), and who sets them. */
export const headCoversKey = (workspaceId: string) => ['workspaces', workspaceId, 'heads'] as const;
export const useHeadCovers = (workspaceId: string, enabled = true) =>
  useQuery({
    queryKey: headCoversKey(workspaceId),
    queryFn: () => api.get<HeadCovers>(`/workspaces/${encodeURIComponent(workspaceId)}/heads`),
    enabled,
    staleTime: 60_000,
  });

/** A head's „Hintergrundbild“ set: what it is now. */
export const setHeadCover = (workspaceId: string, head: HeadKey, input: SetPageCoverInput) =>
  api.put<{ cover: PageCover | null }>(
    `/workspaces/${encodeURIComponent(workspaceId)}/heads/${encodeURIComponent(head)}`,
    input,
  );

/** The workspace's services the picture panel offers, as on a slide. */
export const documentToolsQuery = (documentId: string) => ({
  queryKey: ['documents', documentId, 'tools'],
  queryFn: () => api.get<WriterTools>(`${documentPath(documentId)}/tools`),
  staleTime: 5 * 60_000,
});

export const useDocumentTools = (documentId: string, enabled: boolean) =>
  useQuery({ ...documentToolsQuery(documentId), enabled });

/** A page's „Hintergrundbild“ set (into its file's front matter): what it is now. */
export const setPageCover = (pageId: string, input: SetPageCoverInput) =>
  api.put<{ cover: PageCover | null }>(`${documentPath(pageId)}/cover`, input);

/** A page's own picture or video behind its head, as the browser shows it. */
export const pageCoverFileUrl = (fileId: string) =>
  `${API_PREFIX}/cloud/nodes/${encodeURIComponent(fileId)}/content`;
/** What happens in it while it is open (an event stream): steps, comments, who else is there. */
export const documentLiveUrl = (documentId: string) =>
  `${API_PREFIX}${documentPath(documentId)}/live`;
/** Who lists one's asks (`useOwnAiAsks`): told when one is made, from whichever bar or comment. */
const asksMade = new Set<() => void>();

/**
 * One's own asks of a document AI in the workspace – at work, or done within the day. No live
 * stream reaches the side bar: asked again every 2 s while one works, else now and then.
 */
export function useOwnAiAsks(workspaceId: string) {
  const queryClient = useQueryClient();
  // One made anywhere is listed at once, not on the next look.
  useEffect(() => {
    const tell = () =>
      void queryClient.invalidateQueries({ queryKey: writerKeys.asks(workspaceId) });
    asksMade.add(tell);
    return () => {
      asksMade.delete(tell);
    };
  }, [queryClient, workspaceId]);
  return useQuery({
    queryKey: writerKeys.asks(workspaceId),
    queryFn: () =>
      api.get<WriterAiAsk[]>(
        `/workspaces/${encodeURIComponent(workspaceId)}/document-ai-proposals`,
      ),
    enabled: !!workspaceId,
    refetchInterval: (query) =>
      query.state.data?.some((ask) => ask.status === 'running') ? 2_000 : 30_000,
  });
}
