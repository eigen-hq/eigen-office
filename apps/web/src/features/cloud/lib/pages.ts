import {
  CLOUD_NOTES_FOLDER,
  inCloudNotes,
  isWriterMarkdown,
  type CloudNode,
  type MeResponse,
} from '@slider/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { cloudKeys, layWaitingPages, postPage, queryKeys, waitingPage } from '@/lib/api';
import type { PagePlaceAndName } from '@/lib/kept-pages';
import { sendOutcome } from '@/lib/outbox';
import { t } from '@/lib/i18n';

/*
 * Pages: Markdown files read as Notion pages (`features/pages`). They lie in folders and areas and
 * are shared and deleted as files are, but belong to the pages (`app: 'pages'`): no list of the
 * files shows them, nor the diagrams drawn on them – a page's menu downloads it. An area has its
 * Startseite, the page „Startseite“ at its top where its pages lie. Notes are apart from them (the
 * user, 2026-12-28): pages in the folder „Notizen“ at the top of an area or of one's own files
 * (`NotesPage`). Pages made from a page lie beside it.
 */

export const isPageName = isWriterMarkdown;

/** A page's title: its file's name without the ending. */
export const pageTitle = (name: string) => name.replace(/\.(md|markdown)$/i, '');

/** The file an area's Startseite is. */
const HOME_PAGE_NAME = 'Startseite.md';
/** A place's Startseite: it belongs to the place – emptied, never deleted. */
export const isHomePage = (name: string) => name.toLowerCase() === HOME_PAGE_NAME.toLowerCase();
/** The folder at a place's top its notes lie in – one's own, or an area's. */
export const NOTES_FOLDER = CLOUD_NOTES_FOLDER;
/** Whether a node is a note, by the folders it lies in from the top (itself not one of them). */
export const isNoteIn = (
  node: Pick<CloudNode, 'app' | 'kind' | 'name'>,
  folders: readonly { name: string }[],
) =>
  node.app === 'pages' &&
  node.kind === 'file' &&
  isPageName(node.name) &&
  folders.length === 1 &&
  inCloudNotes(folders);
/** `?neu` on a page's address: just made, it opens to be written in. */
export const NEW_PAGE_PARAM = 'neu';

type NewPage = PagePlaceAndName & { markdown?: string };

/**
 * A new page, and Cloud's lists know it at once (a new „Notizen“ folder too). Without a
 * connection it is made here and goes to the server as that is back (`keepNewPage`).
 */
export function useCreatePage(workspaceId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async ({ markdown = '', ...input }: NewPage) => {
      const id = crypto.randomUUID();
      try {
        const node = await postPage(workspaceId, id, input, markdown);
        void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
        return node;
      } catch (error) {
        const by = queryClient.getQueryData<MeResponse>(queryKeys.me)?.viewer.author;
        if (sendOutcome(error) !== 'unreachable' || !by) throw error;
        const { keepNewPage } = await import('@/features/pages');
        const make = {
          ...input,
          // Called as its project, whatever is written on it.
          ...(input.projectId && { namedByHand: true }),
          title: input.title.trim() || t('Neue Seite'),
          workspaceId,
          by,
          madeAt: new Date().toISOString(),
        };
        const node = (await keepNewPage(id, make, markdown)) ? waitingPage(id) : null;
        // No room for it in this browser.
        if (!node) throw error;
        layWaitingPages(queryClient, workspaceId);
        return node;
      }
    },
    [workspaceId, queryClient],
  );
}
