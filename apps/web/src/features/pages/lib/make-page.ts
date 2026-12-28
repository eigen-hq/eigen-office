import { CLOUD_NOTES_FOLDER } from '@slider/shared';
import { fileOfY, newLineId, seedFileY, toBase64 } from '@slider/shared/page';
import * as Y from 'yjs';
import { postPage } from '@/lib/api';
import { api, ApiError, currentAccount } from '@/lib/api-client';
import {
  dropKeptPage,
  keptPage,
  setKeptPage,
  tellPageMade,
  type KeptPage,
  type PageToMake,
} from '@/lib/kept-pages';
import { sendOutcome } from '@/lib/outbox';
import { showToast } from '@/lib/toast';
import { openPageStore } from './page-store';

/*
 * A page made without a connection: its document is kept in this browser like any page's
 * (`collab.ts`), beside it what its file is to be made with (`KeptPage.make`). The server back,
 * its file is made under the id it has here, the document becomes the page's (`page/adopt`) –
 * each step can be done again after a lost answer – and it is a page as any other.
 */

/** Keeps a new page in this browser, with `markdown` on it. False: there is no room for it. */
export async function keepNewPage(
  id: string,
  make: PageToMake,
  markdown: string,
): Promise<boolean> {
  const account = currentAccount();
  if (!account) return false;
  const lineage = crypto.randomUUID();
  const lines = markdown.split('\n').map((text) => ({ id: newLineId(), text }));
  const doc = seedFileY(lines, 'seed');
  const store = await openPageStore(account, id, lineage, doc);
  if (store) {
    await store.destroy();
    setKeptPage(account, id, { lineage, at: Date.now(), unsent: true, make });
  }
  doc.destroy();
  return keptPage(account, id) !== null;
}

/** Whether the page's file or document is still to be brought to the server. */
export const isToBring = (kept: KeptPage | null): kept is KeptPage =>
  !!kept && !!(kept.make ?? kept.adopt ?? kept.trash);

/** Its place gone, or a page of its name there meanwhile: where it goes instead. */
function elsewhere(make: PageToMake, error: unknown): PageToMake | null {
  if (!(error instanceof ApiError)) return null;
  const taken = error.status === 409 && error.code === 'cloud_conflict';
  if (!taken && error.status !== 403 && error.status !== 404) return null;
  const next: PageToMake = {
    ...make,
    areaId: taken ? make.areaId : null,
    parentId: null,
    path: CLOUD_NOTES_FOLDER,
    onlyNew: false,
  };
  const same =
    !make.onlyNew && !make.parentId && !make.areaId && !next.areaId && make.path === next.path;
  return same ? null : next;
}

/** Makes its file; what was typed is never dropped: refused where it was to go, it is a note. */
async function makeFile(account: string, id: string, make: PageToMake, markdown: string) {
  try {
    return await postPage(make.workspaceId, id, make, markdown);
  } catch (error) {
    const next = elsewhere(make, error);
    if (!next) throw error;
    const kept = keptPage(account, id);
    if (kept) setKeptPage(account, id, { ...kept, make: next });
    const node = await postPage(next.workspaceId, id, next, markdown);
    showToast(
      make.onlyNew
        ? `Eine „${make.title}“ gibt es inzwischen – deine liegt in „Notizen“.`
        : `„${make.title}“ liegt jetzt in deinen „Notizen“: Den Ort gibt es nicht mehr.`,
      'danger',
    );
    return node;
  }
}

/** Called so on the server, or with the number that kept it apart from another („… 2.md“). */
const isCalled = (name: string, title: string) =>
  name.startsWith(title) && /^( \d+)?\.md$/i.test(name.slice(title.length));

/** Refused (one is called so there), it keeps the name it has. */
async function rename(id: string, name: string, fromText: boolean) {
  try {
    await api.patch(`/cloud/nodes/${id}`, { name, fromText });
  } catch (error) {
    if (sendOutcome(error) !== 'refused') throw error;
  }
}

/**
 * Brings a page made here to the server, `doc` as it stands now. Throws where the server is out of
 * reach or refuses it: it stays kept, and to be brought. False: it went into the „Papierkorb“.
 */
export async function bringPage(
  account: string,
  id: string,
  lineage: string,
  doc: Y.Doc,
): Promise<boolean> {
  const { make } = keptPage(account, id) ?? {};
  if (make) {
    const markdown = fileOfY(doc, [])
      .map((line) => line.text)
      .join('\n');
    const { name } = await makeFile(account, id, make, markdown);
    // Named by hand, or anew since it was first sent (that answer may have got lost).
    const now = keptPage(account, id)?.make ?? make;
    const called = isCalled(name, now.title);
    if (!called) await rename(id, `${now.title}.md`, !now.namedByHand);
    // As it is called there now, it stays: the number a taken name got too.
    if (now.namedByHand && called) await rename(id, name, false);
    const { make: _, ...kept } = keptPage(account, id) ?? { lineage, at: Date.now() };
    setKeptPage(account, id, { ...kept, unsent: true, adopt: true });
  }
  if (keptPage(account, id)?.adopt || !make) {
    try {
      await api.post<void>(`/documents/${encodeURIComponent(id)}/page/adopt`, {
        lineage,
        state: toBase64(Y.encodeStateAsUpdate(doc)),
      });
    } catch (error) {
      // Refused: this one already (its answer got lost), or another was first – the sync after
      // tells which.
      if (sendOutcome(error) !== 'refused') throw error;
    }
    const kept = keptPage(account, id);
    if (kept) {
      const { adopt: _, ...rest } = kept;
      setKeptPage(account, id, rest);
    }
  }
  const trashed = keptPage(account, id)?.trash;
  if (trashed) {
    await api.post('/cloud/nodes/trash', { ids: [id] });
    dropKeptPage(account, id);
  }
  if (make) tellPageMade(make.workspaceId);
  return !trashed;
}
