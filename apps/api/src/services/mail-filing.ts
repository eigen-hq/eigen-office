import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { storeUpload } from './cloud/files';
import { mailAttachment, ownThread } from './mail';

/**
 * Puts a mail's attachment into Cloud: into the place named – none, into the person's own files.
 * A file of that name there already: both are kept.
 */
export async function fileMailAttachment(
  deps: AppDeps,
  userId: string,
  threadId: string,
  input: { attachmentId: string; areaId: string | null; parentId: string | null },
): Promise<{ nodeId: string; name: string }> {
  const { account } = await ownThread(deps, userId, threadId);
  const { name, type, bytes } = await mailAttachment(deps, userId, threadId, input.attachmentId);
  const { parentId, areaId } = input;
  const { node } = await storeUpload(
    deps,
    userId,
    account.workspaceId,
    { name, keepBoth: true, ...(parentId ? { parentId } : areaId ? { areaId } : {}) },
    {
      data: (async function* () {
        yield bytes;
      })(),
      size: bytes.byteLength,
      mimeType: type,
    },
  ).catch((error: unknown) => {
    if (error instanceof Error && 'status' in error) throw error;
    throw badRequest('Der Anhang ließ sich nicht ablegen.');
  });
  return { nodeId: node.id, name: node.name };
}
