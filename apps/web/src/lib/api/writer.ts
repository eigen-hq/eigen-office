import { API_PREFIX, type WriterOpened } from '@slider/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api-client';

/**
 * Text documents – Cloud's pages. A document is a file in Cloud: its text and its comments are
 * read here; renaming, deleting and restoring it are Cloud's own calls with its id.
 */

type DocumentScope = 'all' | 'trash';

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

/** What happens in it while it is open (an event stream): steps, comments, who else is there. */
export const documentLiveUrl = (documentId: string) =>
  `${API_PREFIX}${documentPath(documentId)}/live`;
