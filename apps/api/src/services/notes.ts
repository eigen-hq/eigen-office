import { and, eq, inArray } from 'drizzle-orm';
import {
  CLOUD_NOTE_FILES_FOLDER,
  CLOUD_NOTES_FOLDER,
  type CloudNode,
  type CloudNoteInput,
} from '@slider/shared';
import { attachments } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { uploadOf } from './chat-files';
import { cloudContext } from './cloud/context';
import { storeUpload } from './cloud/files';

/*
 * A note from the field over one's notes (Cloud's „Notizen“): what was typed – its first line the
 * title, the rest its text. A page in one's own „Notizen“ (`app: 'pages'`); the files put on it
 * go into one's own „Notiz-Dateien“, linked at its end – a page holds no files.
 */

/** How long a note's title (its file's name) may be. */
const MAX_TITLE = 120;

/** A title as a file's name: no marks a name may not hold, one line, not too long. */
export function noteName(title: string) {
  const clean = title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  if (!clean) return 'Neue Notiz';
  return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1).trimEnd()}…` : clean;
}

/** Typed as it is: the first line the title – a long one cut there, the words kept whole (`whole`). */
function plainNote(text: string): { title: string; text: string; whole: boolean } {
  const [first = '', ...rest] = text.split('\n');
  const long = first.trim().length > MAX_TITLE;
  return { title: first, text: (long ? text : rest.join('\n')).trim(), whole: long };
}

export const bytesOf = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  return {
    data: (async function* () {
      yield bytes;
    })(),
    size: bytes.byteLength,
    mimeType: 'text/markdown; charset=utf-8',
    checked: true,
  };
};

export async function createNote(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: CloudNoteInput,
): Promise<CloudNode> {
  // Members only (throws otherwise).
  await cloudContext(deps.db, workspaceId, userId);
  // Only one's own uploads in this workspace are taken.
  const files = input.attachments.length
    ? await deps.db
        .select({ id: attachments.id, name: attachments.name, type: attachments.type })
        .from(attachments)
        .where(
          and(
            eq(attachments.workspaceId, workspaceId),
            eq(attachments.userId, userId),
            inArray(attachments.id, input.attachments),
          ),
        )
    : [];
  const typed = input.text.trim();
  if (!typed && files.length === 0) throw badRequest('Schreib erst, worum es geht.');
  const written = plainNote(typed);
  // The files into one's own files, each linked where the note ends.
  const links: string[] = [];
  for (const file of files) {
    try {
      const upload = await uploadOf(deps, file);
      if (!upload) continue;
      const { node } = await storeUpload(
        deps,
        userId,
        workspaceId,
        {
          name: file.name,
          path: CLOUD_NOTE_FILES_FOLDER,
          keepBoth: true,
          ...(input.areaId ? { areaId: input.areaId } : {}),
        },
        upload,
      );
      const name = node.name.replace(/[[\]]/g, '');
      links.push(`- [${name}](/w/${workspaceId}/dateien?datei=${encodeURIComponent(node.id)})`);
    } catch (error) {
      deps.log.info(`Note file ${file.id} not put into own files: ${String(error)}`);
    }
  }
  const markdown = [written.text, links.join('\n')].filter(Boolean).join('\n\n');
  const { node } = await storeUpload(
    deps,
    userId,
    workspaceId,
    {
      name: `${noteName(written.title)}.md`,
      ...(input.areaId
        ? { areaId: input.areaId }
        : input.parentId
          ? { parentId: input.parentId }
          : { path: CLOUD_NOTES_FOLDER }),
      keepBoth: true,
      app: 'pages',
      // Its first line stands in its name alone: following its text it would be lost.
      namedByHand: !written.whole && !!written.title.trim(),
    },
    bytesOf(markdown),
  );
  return node;
}
