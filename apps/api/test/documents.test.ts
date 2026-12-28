import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { writerOpenedSchema, type CloudUploadResult } from '@slider/shared';
import {
  backgroundOfY,
  pageOfY,
  pageSchema,
  setBackgroundY,
  setPageY,
  toBase64,
  fromBase64,
  type PageBackground,
  type PageSyncAnswer,
} from '@slider/shared/page';
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { cloudVersions } from '../src/db/schema';
import { closeOpenPages } from '../src/routes/documents';
import { DocumentLive, editDocument } from '../src/services/documents';
import { PageLive } from '../src/services/page-live';
import { createTestContext, type TestContext } from './helpers';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestContext();
});
afterEach(() => ctx.cleanup());

describe('pages', () => {
  it('has a page open live: one shared document per page, typing written into the file as line steps, the file changed elsewhere merged in, the same document again after a restart', async () => {
    const source = '# Titel\n\nErster Absatz.\n\n- eins\n- zwei\n\nEnde\n';
    const bytes = new TextEncoder().encode(source);
    const brought = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/cloud/files?name=Seite.md&app=pages`,
      {
        method: 'POST',
        body: bytes,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(bytes.length),
        },
      },
    );
    expect(brought.status).toBeLessThan(300);
    const page = ((await brought.json()) as CloudUploadResult).node;
    const content = async () => (await ctx.request(`/api/cloud/nodes/${page.id}/content`)).text();
    const versions = async () =>
      (await ctx.deps.db.select().from(cloudVersions).where(eq(cloudVersions.nodeId, page.id)))
        .length;
    const sync = async (body: { lineage: string | null; sv: string }) => {
      const answer = await ctx.request(`/api/documents/${page.id}/page/sync`, {
        method: 'POST',
        json: body,
      });
      expect(answer.status).toBe(200);
      return (await answer.json()) as PageSyncAnswer;
    };

    // Opened: the server's document, whole; nothing written.
    const browser = new Y.Doc();
    const first = await sync({ lineage: null, sv: '' });
    expect(first.reset).toBe(true);
    Y.applyUpdate(browser, fromBase64(first.update));
    expect(pageOfY(browser).child(1).textContent).toBe('Erster Absatz.');
    expect(await versions()).toBe(1);
    // Opened again in the same lineage: nothing it lacks.
    const again = await sync({
      lineage: first.lineage,
      sv: toBase64(Y.encodeStateVector(browser)),
    });
    expect(again.reset).toBe(false);
    Y.applyUpdate(browser, fromBase64(again.update));
    expect(await content()).toBe(source);
    // Where one is in the page: passed on, and handed to who opens it after (their carets at
    // once); a caret without its tab is refused, a tab's goes with its live stream.
    const here = new Awareness(browser);
    here.setLocalStateField('user', { name: 'Anna' });
    const caret = (tab?: string) =>
      ctx.request(`/api/documents/${page.id}/page/awareness`, {
        method: 'POST',
        json: { update: toBase64(encodeAwarenessUpdate(here, [browser.clientID])), tab },
      });
    const carets = async () => (await sync({ lineage: null, sv: '' })).awareness;
    const stream = await ctx.request(`/api/documents/${page.id}/live?tab=tab0000000000001`);
    expect((await caret()).status).toBe(400);
    expect((await caret('tab0000000000001')).status).toBe(204);
    const later = new Awareness(new Y.Doc());
    applyAwarenessUpdate(later, fromBase64((await carets())!), 'server');
    expect(later.getStates().get(browser.clientID)).toEqual({ user: { name: 'Anna' } });
    await stream.body!.cancel();
    await expect.poll(carets).toBeUndefined();
    // Sent before the tab went and come after it: no caret nobody takes away.
    here.setLocalStateField('user', { name: 'Anna' });
    expect((await caret('tab0000000000001')).status).toBe(204);
    expect(await carets()).toBeUndefined();
    here.destroy();
    later.destroy();

    // Typed into: the update sent, the file written a moment later – only that line.
    const typeInto = async (at: number, text: string) => {
      const sv = Y.encodeStateVector(browser);
      const blocks: ReturnType<typeof pageOfY>[] = [];
      pageOfY(browser).forEach((node, _, index) =>
        blocks.push(
          index === at ? pageSchema.nodes.paragraph!.create(null, pageSchema.text(text)) : node,
        ),
      );
      setPageY(browser, pageSchema.nodes.doc!.create(null, blocks), 'typed');
      return ctx.request(`/api/documents/${page.id}/page/update`, {
        method: 'POST',
        json: {
          lineage: first.lineage,
          update: toBase64(Y.encodeStateAsUpdate(browser, sv)),
          client: browser.clientID,
        },
      });
    };
    expect((await typeInto(1, 'Erster Absatz, getippt.')).status).toBe(204);
    await expect
      .poll(content, { timeout: 5_000 })
      .toBe('# Titel\n\nErster Absatz, getippt.\n\n- eins\n- zwei\n\nEnde\n');
    const lines = writerOpenedSchema
      .parse(await (await ctx.request(`/api/documents/${page.id}`)).json())
      .content.blocks.map((block) => block.id);
    expect(lines).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8']);
    // Killed right after writing (no time to keep anything after): the next server goes on in
    // the same lineage, the typing in the page once.
    const killed = new PageLive(ctx.deps, new DocumentLive());
    const after = await killed.sync(ctx.ownerId, page.id, {
      lineage: first.lineage,
      sv: toBase64(Y.encodeStateVector(browser)),
    });
    expect(after.reset).toBe(false);
    Y.applyUpdate(browser, fromBase64(after.update));
    expect(pageOfY(browser).child(1).textContent).toBe('Erster Absatz, getippt.');
    await killed.closeAll();
    // Typed on: one version of the file while the typing goes on, not one per write.
    expect(await versions()).toBe(2);

    // Changed elsewhere while open (an agent's step): read into the page, what is typed stays.
    await editDocument(ctx.deps, ctx.deps.documentLive!, ctx.ownerId, page.id, {
      operations: [
        {
          type: 'setParagraph',
          id: 'L8',
          paragraph: { kind: 'text', runs: [{ text: 'Schluss' }] },
        },
      ],
      clientEditId: crypto.randomUUID(),
    });
    const merged = await sync({
      lineage: first.lineage,
      sv: toBase64(Y.encodeStateVector(browser)),
    });
    Y.applyUpdate(browser, fromBase64(merged.update));
    expect(pageOfY(browser).lastChild!.textContent).toBe('Schluss');
    expect(pageOfY(browser).child(1).textContent).toBe('Erster Absatz, getippt.');

    // An update of another lineage is refused: the browser syncs anew.
    const stale = await ctx.request(`/api/documents/${page.id}/page/update`, {
      method: 'POST',
      json: { lineage: crypto.randomUUID(), update: '', client: 1 },
    });
    expect(stale.status).toBe(409);

    // The server stops mid-typing: what was typed is written, the document kept – after the
    // restart the same lineage, the browser's later typing merges without doubling anything.
    expect((await typeInto(0, 'Neuer Titel')).status).toBe(204);
    await closeOpenPages();
    expect((await content()).split('\n')[0]).toBe('Neuer Titel');
    const back = await sync({ lineage: first.lineage, sv: toBase64(Y.encodeStateVector(browser)) });
    expect(back.reset).toBe(false);
    Y.applyUpdate(browser, fromBase64(back.update));
    expect(pageOfY(browser).childCount).toBe(4);
    const written = 'Neuer Titel\n\nErster Absatz, getippt.\n\n- eins\n- zwei\n\nSchluss\n';
    expect(await content()).toBe(written);

    // Its background: a line in the file's front matter, whole again without one; named in the
    // file elsewhere, the open page takes it.
    const ground = (background: PageBackground) => {
      const sv = Y.encodeStateVector(browser);
      setBackgroundY(browser, background);
      return ctx.request(`/api/documents/${page.id}/page/update`, {
        method: 'POST',
        json: {
          lineage: first.lineage,
          update: toBase64(Y.encodeStateAsUpdate(browser, sv)),
          client: browser.clientID,
        },
      });
    };
    expect((await ground('grid-medium')).status).toBe(204);
    await expect
      .poll(content, { timeout: 5_000 })
      .toBe(`---\nbackground: grid-medium\n---\n\n${written}`);
    const named = writerOpenedSchema
      .parse(await (await ctx.request(`/api/documents/${page.id}`)).json())
      .content.blocks.map((block) => block.id)[1]!;
    await editDocument(ctx.deps, ctx.deps.documentLive!, ctx.ownerId, page.id, {
      operations: [
        {
          type: 'setParagraph',
          id: named,
          paragraph: { kind: 'text', runs: [{ text: 'background: dots' }] },
        },
      ],
      clientEditId: crypto.randomUUID(),
    });
    const drawn = await sync({
      lineage: first.lineage,
      sv: toBase64(Y.encodeStateVector(browser)),
    });
    Y.applyUpdate(browser, fromBase64(drawn.update));
    expect(backgroundOfY(browser)).toBe('dots');
    expect((await ground('none')).status).toBe(204);
    await expect.poll(content, { timeout: 5_000 }).toBe(written);

    // Deleted a moment after: what is typed then is refused, not taken and written nowhere.
    const trash = { method: 'POST', json: { ids: [page.id] } };
    expect((await ctx.request('/api/cloud/nodes/trash', trash)).status).toBe(200);
    expect((await ground('dots')).status).toBe(404);
  });
});
