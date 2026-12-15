import {
  API_PREFIX,
  CLOUD_NOTES_FOLDER,
  type CloudNode,
  type CloudNoteInput,
  type CloudUploadResult,
} from '@slider/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { cloudKeys } from '@/lib/api';
import { accountHeader, api, apiErrorFromText, unreachableError } from '@/lib/api-client';

/*
 * Pages: Markdown files read as Notion pages (`features/pages`). They lie in folders and areas and
 * are shared and deleted as files are, but belong to the pages (`app: 'pages'`): no list of the
 * files shows them, nor the diagrams drawn on them – a page's menu downloads it. An area has its
 * Startseite, the page „Startseite“ at its top where its pages lie; one's own pages are notes, in
 * „Meine Dateien“'s folder „Notizen“ (`NotesPage`). Pages made from a page lie beside it.
 */

export const isPageName = (name: string) => /\.(md|markdown)$/i.test(name);

/** A page's title: its file's name without the ending. */
export const pageTitle = (name: string) => name.replace(/\.(md|markdown)$/i, '');

/** The file an area's Startseite is. */
export const HOME_PAGE_NAME = 'Startseite.md';
/** A place's Startseite: it belongs to the place – emptied, never deleted. */
export const isHomePage = (name: string) => name.toLowerCase() === HOME_PAGE_NAME.toLowerCase();
/** The folder in „Meine Dateien“ one's own pages – the notes – lie in. */
export const NOTES_FOLDER = CLOUD_NOTES_FOLDER;
/** `?neu` on a page's address: just made, it opens to be written in. */
export const NEW_PAGE_PARAM = 'neu';

/**
 * A new page, its Markdown sent as a file: beside the others of its name (`keepBoth`: „Neue Seite
 * 2.md“), in a folder, at an area's top or in one's own files – `path` makes folders on the way.
 */
export interface NewPage {
  title: string;
  parentId?: string | null;
  areaId?: string | null;
  path?: string;
  markdown?: string;
  /**
   * Only as a new file: one of that name there already is refused (409, nothing stored) instead
   * of a „… 2.md“ beside it – an area's Startseite is one file.
   */
  onlyNew?: boolean;
}

export async function createPage(workspaceId: string, input: NewPage): Promise<CloudNode> {
  const params = new URLSearchParams({ name: `${input.title.trim() || 'Neue Seite'}.md` });
  // A page, not a file among the files (and „Notizen“ made on the way with it).
  params.set('app', 'pages');
  if (input.onlyNew) params.set('ifVersion', 'none');
  else params.set('keepBoth', '1');
  if (input.parentId) params.set('parentId', input.parentId);
  if (input.areaId) params.set('areaId', input.areaId);
  if (input.path) params.set('path', input.path);
  let response: Response;
  try {
    response = await fetch(
      `${API_PREFIX}/workspaces/${encodeURIComponent(workspaceId)}/cloud/files?${params}`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          ...accountHeader(),
          Accept: 'application/json',
          'Content-Type': 'text/markdown; charset=utf-8',
        },
        body: input.markdown ?? '',
      },
    );
  } catch {
    throw unreachableError();
  }
  const text = await response.text();
  if (!response.ok) throw apiErrorFromText(response.status, text);
  return (JSON.parse(text) as CloudUploadResult).node;
}

/** `createPage`, and Cloud's lists know it at once (a new „Notizen“ folder too). */
export function useCreatePage(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (input: NewPage) => {
      const node = await createPage(workspaceId, input);
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
      return node;
    },
    [workspaceId, queryClient],
  );
}

/**
 * A note from the field over the notes: the words (the first line its title) and the files put on
 * it – or, `write`, written up by the AI (`services/notes.ts`). Cloud's lists know it at once.
 */
export function useCreateNote(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (input: CloudNoteInput) => {
      const node = await api.post<CloudNode>(`/workspaces/${workspaceId}/cloud/notes`, input);
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
      return node;
    },
    [workspaceId, queryClient],
  );
}
