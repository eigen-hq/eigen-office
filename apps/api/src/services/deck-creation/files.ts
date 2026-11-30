import type Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import { ZodError } from 'zod';
import type { CreationFile, Viewer } from '@slider/shared';
import { cloudNodes } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { ApiError } from '../../http/errors';
import { storeUpload, type UploadSource } from '../cloud/files';
import { ToolChatError } from '../tool-chat';
import { editTarget } from '../edits';

/**
 * The files a new deck is built from: given at the prompt on Folie 1 (pasted or picked) or by a
 * KI-App (`build_presentation`). They are ordinary files in Cloud – beside the deck's own file,
 * so whoever sees the deck sees them – and the AI reads them as Cloud's chat does (`read_file`).
 */

/** `POST /decks/:id/creation/files?name=`: the file goes into the deck's folder in Cloud. */
export async function storeCreationFile(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  name: string,
  source: UploadSource,
): Promise<CreationFile> {
  const target = await editTarget(deps, viewer, deckId);
  const place = target.deck.cloudNodeId
    ? (
        await deps.db
          .select({ parentId: cloudNodes.parentId, areaId: cloudNodes.areaId })
          .from(cloudNodes)
          .where(eq(cloudNodes.id, target.deck.cloudNodeId))
      )[0]
    : undefined;
  const stored = await storeUpload(
    deps,
    viewer.author.id,
    target.deck.workspaceId,
    {
      name,
      keepBoth: true,
      ...(place?.parentId ? { parentId: place.parentId } : {}),
      ...(place?.areaId && !place.parentId ? { areaId: place.areaId } : {}),
    },
    source,
  );
  return { id: stored.node.id, name: stored.node.name };
}

/** The tool the building AI reads the given files with – Cloud's `read_file`, nothing else. */
export const CREATION_FILE_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'read_file',
    description:
      'Reads the text of one of the files given for the deck (listed in your first message), page by page: PDFs, documents, presentations, spreadsheets, text files. A long text comes in parts – the answer says with which page to read on. Pictures have no text.',
    input_schema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'The file id from the list.' },
        page: { type: 'integer', minimum: 1, description: 'Start here (default 1).' },
      },
      required: ['file'],
    },
  },
];

/** The list of given files for the AI's first message; `null` without any. */
export function filesBrief(files: readonly CreationFile[]): string | null {
  if (files.length === 0) return null;
  return `<given_files>\nThe files given for the deck – read what matters with read_file:\n${files
    .map((file) => `- ${file.id}: „${file.name}“`)
    .join('\n')}\n</given_files>`;
}

/** Runs `read_file` for the building AI: only on the given files, as the person who started it. */
export async function readCreationFile(
  deps: AppDeps,
  viewer: Viewer,
  workspaceId: string,
  files: readonly CreationFile[],
  input: unknown,
): Promise<{ content: string; isError?: true }> {
  const wanted = (input as { file?: unknown } | null)?.file;
  if (!files.some((file) => file.id === wanted))
    return { content: 'That is not one of the given files.', isError: true };
  try {
    // Loaded when used: cloud-chat reaches back to the deck creation through the KI-Apps.
    const { runTool: runCloudTool } = await import('../cloud-chat');
    const ran = await runCloudTool(
      deps,
      { userId: viewer.author.id, workspaceId },
      'read_file',
      input,
    );
    return { content: ran.content };
  } catch (caught) {
    if (caught instanceof ZodError) return { content: `Invalid input: ${caught.message}`, isError: true };
    if (caught instanceof ToolChatError || caught instanceof ApiError)
      return { content: caught.message, isError: true };
    deps.log.warn(`Creation read_file failed: ${String(caught)}`);
    return { content: 'The file could not be read – a problem on the server.', isError: true };
  }
}
