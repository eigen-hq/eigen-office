import { CLOUD_NOTES_FOLDER } from '@slider/shared';
import { fileOfY, newLineId, seedFileY, toBase64 } from '@slider/shared/page';
import * as Y from 'yjs';
import { postPage, untilSent } from '@/lib/api';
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
import { t } from '@/lib/i18n';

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

/**
 * The page is gone from the server, or not one's to change any more, and something typed here never
 * got there: all that stands on it becomes a new page in one's own „Notizen“, brought there as any
 * made here. The page itself is let go only once the note is kept. The note's id – null: nothing
 * waited (another tab was first), or it could not be kept, then the page stays as it is.
 */
export async function keepAsNote(
  account: string,
  id: string,
  typed: Y.Doc,
  gone: boolean,
): Promise<string | null> {
  const save = async () => {
    const kept = keptPage(account, id);
    if (!kept?.unsent || !kept.page || kept.make || kept.adopt || kept.trash) return null;
    const { page } = kept;
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(typed));
      // What another tab typed on it is in its database.
      await (await openPageStore(account, id, kept.lineage, doc))?.destroy();
      const note = crypto.randomUUID();
      const lineage = crypto.randomUUID();
      const store = await openPageStore(account, note, lineage, doc);
      if (!store) return null;
      await store.destroy();
      const now = Date.now();
      setKeptPage(account, note, {
        lineage,
        at: now,
        unsent: true,
        make: {
          ...page,
          areaId: null,
          path: CLOUD_NOTES_FOLDER,
          madeAt: new Date(now).toISOString(),
        },
      });
      if (!keptPage(account, note)) return null;
      dropKeptPage(account, id);
      showToast(
        t('{{value}} – dein Text liegt jetzt in deinen „Notizen“.', {
          value: gone
            ? t('„{{title}}“ gibt es nicht mehr', { title: page.title })
            : t('„{{title}}“ darfst du nicht mehr ändern', { title: page.title }),
        }),
        'danger',
      );
      tellPageMade(page.workspaceId);
      return note;
    } finally {
      doc.destroy();
    }
  };
  // Every tab hears of it as the server is back: one note, not one each.
  return navigator.locks ? navigator.locks.request(`slider-page-note:${id}`, save) : save();
}

/** Whether the page's file or document is still to be brought to the server. */
export const isToBring = (kept: KeptPage | null): kept is KeptPage =>
  !!kept && !!(kept.make ?? kept.adopt ?? kept.trash);

/** Its place gone, or a page of its name there meanwhile: where it goes instead. */
function elsewhere(make: PageToMake, error: unknown): PageToMake | null {
  if (!(error instanceof ApiError)) return null;
  const taken = error.status === 409 && error.code === 'cloud_conflict';
  if (!taken && error.status !== 403 && error.status !== 404) return null;
  const { projectId: _, ...page } = make;
  const next: PageToMake = {
    ...page,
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
        ? t('Eine „{{title}}“ gibt es inzwischen – deine liegt in „Notizen“.', {
            title: make.title,
          })
        : t('„{{title}}“ liegt jetzt in deinen „Notizen“: Den Ort gibt es nicht mehr.', {
            title: make.title,
          }),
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
export function bringPage(
  account: string,
  id: string,
  lineage: string,
  doc: Y.Doc,
): Promise<boolean> {
  // Open here and brought by `sendKeptPages` at once: one goes, the sync after it sends the rest.
  const under = bringing.get(id);
  if (under) return under;
  const going = bring(account, id, lineage, doc).finally(() => bringing.delete(id));
  bringing.set(id, going);
  return going;
}

const bringing = new Map<string, Promise<boolean>>();

async function bring(account: string, id: string, lineage: string, doc: Y.Doc): Promise<boolean> {
  const { make } = keptPage(account, id) ?? {};
  if (make) {
    const markdown = fileOfY(doc, [])
      .map((line) => line.text)
      .join('\n');
    // The folder, area or project it goes into may have been made here as well: that one first.
    await untilSent([make.parentId, make.areaId, make.projectId]);
    const { name } = await makeFile(account, id, make, markdown);
    // Named by hand, or anew since it was first sent (that answer may have got lost).
    const now = keptPage(account, id)?.make ?? make;
    const called = isCalled(name, now.title);
    if (!called) await rename(id, `${now.title}.md`, !now.namedByHand);
    // As it is called there now, it stays: the number a taken name got too.
    if (now.namedByHand && called) await rename(id, name, false);
    // Another tab brought it at once and was through first: what it wrote down stands.
    const there = keptPage(account, id);
    if (there && !isToBring(there)) return true;
    const { make: _, ...kept } = there ?? { lineage, at: Date.now() };
    const page = { workspaceId: now.workspaceId, title: now.title, by: now.by };
    setKeptPage(account, id, { ...kept, page, unsent: true, adopt: true });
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
