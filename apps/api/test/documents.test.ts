import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { blankOdt, OdtDocument } from '@slider/odt';
import {
  inkStrokeLines,
  writerAiAskSchema,
  writerAiProposalSchema,
  writerCommentSchema,
  writerDocumentSchema,
  writerEditResultSchema,
  writerOpenedSchema,
  type CloudNodeDetail,
  type WorkspaceRole,
  type WriterComment,
  type WriterDocument,
  type WriterEditResult,
  type WriterOpened,
  type WriterParagraphBlock,
} from '@slider/shared';
import {
  pageOfY,
  pageSchema,
  setPageY,
  toBase64,
  fromBase64,
  type PageSyncAnswer,
} from '@slider/shared/page';
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { cloudNodes, cloudVersions, documentAiProposals, workspaceMembers } from '../src/db/schema';
import { closeOpenPages } from '../src/routes/documents';
import { DocumentLive } from '../src/services/documents';
import { PageLive } from '../src/services/page-live';
import { documentAiIdle, keepInkWithItsText, planChanges } from '../src/services/document-ai';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import type { WriterPage } from '@slider/shared';
import type { Renderer, RenderJob } from '../src/render';
import { RenderTimedOut, RenderUnavailable } from '../src/render/pool';
import { serveDocumentRender } from '../src/services/document-pages';
import { odsFromCsv } from '../src/services/ods';
import JSZip from 'jszip';
import { createTestContext, signedInUser, type TestContext } from './helpers';
import { makeSlidesPdf } from './pdf';

/** A text document LibreOffice wrote: head, foot, page numbers, lists, a table, a picture. */
const REPORT = fileURLToPath(new URL('../../../e2e/fixtures/projektbericht.odt', import.meta.url));
const DEMO = fileURLToPath(new URL('../../../e2e/fixtures/slider-demo.odp', import.meta.url));

/** The AI as far as a document uses it: scripted answers, the requests recorded. */
const ai = {
  steps: [] as Anthropic.Beta.BetaContentBlock[][],
  requests: [] as Anthropic.Beta.MessageCreateParams[],
  client: (apiKey: string): Anthropic =>
    ({
      models: {
        retrieve: async (model: string) => ({ id: model, apiKey, max_tokens: 128_000 }),
        list: () =>
          (async function* () {
            await Promise.resolve();
            yield { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5', apiKey };
          })(),
      },
      beta: {
        messages: {
          stream: (body: Anthropic.Beta.MessageCreateParams) => {
            ai.requests.push(structuredClone(body));
            const content = ai.steps.shift();
            return {
              finalMessage: async () => {
                if (!content) throw new Error('no scripted answer left');
                return {
                  id: `msg_${Math.random()}`,
                  type: 'message',
                  role: 'assistant',
                  model: 'claude-sonnet-5-5',
                  content,
                  stop_reason: content.some((block) => block.type === 'tool_use')
                    ? 'tool_use'
                    : 'end_turn',
                  stop_sequence: null,
                  usage: { input_tokens: 10, output_tokens: 10 },
                };
              },
              currentMessage: undefined,
              abort: () => {},
            };
          },
        },
      },
    }) as unknown as Anthropic,
};

let ctx: TestContext;
beforeEach(async () => {
  ai.steps = [];
  ai.requests = [];
  ctx = await createTestContext({ anthropic: ai.client });
});
afterEach(() => ctx.cleanup());

async function member(name: string, role: WorkspaceRole) {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person;
}

const text = (block: WriterOpened['content']['blocks'][number] | undefined) =>
  block?.type === 'paragraph' ? block.runs.map((run) => run.text).join('') : null;

describe('Writer – text documents', () => {
  it('keeps a document as a file in Cloud: steps become versions, typing on is one version, comments follow their words, roles decide who writes, a comment handed to the AI changes the text and is taken back', async () => {
    const made = await ctx.request('/api/documents', {
      method: 'POST',
      json: { workspaceId: ctx.workspaceId, title: 'Bericht', template: 'report' },
    });
    expect(made.status).toBe(201);
    const document = writerDocumentSchema.parse(await made.json());
    expect(document).toMatchObject({
      title: 'Bericht',
      fileName: 'Bericht.odt',
      place: 'Meine Dateien',
      permissions: { canEdit: true, canComment: true, canManage: true },
    });

    const open = async (cookie?: string) => {
      const response = await ctx.request(`/api/documents/${document.id}`, { cookie });
      return response.status === 200
        ? writerOpenedSchema.parse(await response.json())
        : response.status;
    };
    const first = (await open()) as WriterOpened;
    expect(first.content.seq).toBe(0);
    expect(first.content.page.width).toBeCloseTo(595.3, 0);
    expect(first.content.blocks.map((block) => block.id).slice(0, 3)).toEqual(['w1', 'w2', 'w3']);
    expect(first.content.blocks[0]).toMatchObject({ kind: 'title', look: { size: 28 } });
    expect(first.content.formats.heading1.bold).toBe(true);

    const edit = async (operations: unknown[], cookie?: string, clientEditId?: string) =>
      ctx.request(`/api/documents/${document.id}/edits`, {
        method: 'POST',
        json: { operations, clientEditId: clientEditId ?? crypto.randomUUID() },
        cookie,
      });
    const set = (id: string, value: string) => ({
      type: 'setParagraph',
      id,
      paragraph: { kind: 'text', runs: [{ text: value }] },
    });

    // A comment on „Welt“, before anything is typed in front of it.
    const sentOnce = crypto.randomUUID();
    const one = await edit([set('w3', 'Hallo Welt')], undefined, sentOnce);
    const result = writerEditResultSchema.parse(await one.json());
    expect(result).toMatchObject({ seq: 1, dropped: [] });
    const commented = await ctx.request(`/api/documents/${document.id}/comments`, {
      method: 'POST',
      json: {
        id: crypto.randomUUID(),
        parentId: null,
        body: 'Größer denken',
        anchor: { paragraphId: 'w3', start: 6, end: 10, quote: 'Welt' },
      },
    });
    const comment = writerCommentSchema.parse(await commented.json());
    expect(commented.status).toBe(201);

    // The same step sent again is written once; typing on replaces the version of a moment ago.
    const again = (await (
      await edit([set('w3', 'Anders')], undefined, sentOnce)
    ).json()) as WriterEditResult;
    expect(again.seq).toBe(1);
    const two = (await (
      await edit([
        set('w3', 'Oh, hallo Welt'),
        set('weg', 'gibt es nicht'),
        {
          type: 'insertParagraph',
          id: 'neu1',
          afterId: 'w3',
          paragraph: {
            kind: 'text',
            list: { kind: 'number', level: 0 },
            lineHeight: 1.5,
            runs: [{ text: 'Punkt', bold: true }],
          },
        },
        // A format's own look, for the whole document.
        {
          type: 'setFormatLook',
          format: 'heading2',
          look: { size: 18, bold: false, font: 'Inter' },
        },
      ])
    ).json()) as WriterEditResult;
    expect(two).toMatchObject({ seq: 2, dropped: [1] });
    const versions = await ctx.deps.db
      .select()
      .from(cloudVersions)
      .where(eq(cloudVersions.nodeId, document.id));
    // The new file, and what was typed since.
    expect(versions.map((version) => version.number).sort()).toEqual([1, 2]);
    const detail = (await (
      await ctx.request(`/api/cloud/nodes/${document.id}`)
    ).json()) as CloudNodeDetail;
    expect(detail.node.versionCount).toBe(2);
    expect(detail.node.versionId).toBe(two.versionId);

    const now = (await open()) as WriterOpened;
    expect(now.content.seq).toBe(2);
    expect(text(now.content.blocks[2])).toBe('Oh, hallo Welt');
    const added = now.content.blocks[3] as WriterParagraphBlock;
    expect(added).toMatchObject({
      id: 'neu1',
      list: { kind: 'number', level: 0 },
      lineHeight: 1.5,
      runs: [{ text: 'Punkt', bold: true }],
    });
    expect(now.content.formats.heading2).toMatchObject({ size: 18, bold: false, font: 'Inter' });
    expect(now.content.formats.heading1).toEqual(first.content.formats.heading1);
    expect(
      (await edit([{ type: 'setFormatLook', format: 'heading2', look: { size: 0 } }])).status,
    ).toBe(400);
    const comments = (await (
      await ctx.request(`/api/documents/${document.id}/comments`)
    ).json()) as WriterComment[];
    expect(comments[0]?.anchor).toMatchObject({ paragraphId: 'w3', start: 10, end: 14 });

    // The file itself is a text document any office program reads, as Cloud hands it out.
    const file = await ctx.request(`/api/cloud/nodes/${document.id}/content?download=1`);
    const read = await OdtDocument.open(new Uint8Array(await file.arrayBuffer()));
    expect(read.text()).toContain('Oh, hallo Welt');

    // Photos as for a slide's picture: none before a search on a server without a photo source.
    const photos = await ctx.request(`/api/documents/${document.id}/stock/photos`);
    expect(await photos.json()).toEqual({ photos: [] });
    expect((await ctx.request(`/api/documents/${document.id}/stock/photos?q=Berge`)).status).toBe(
      404,
    );
    // Every id picked asks the photo service with the workspace's key: a script trying made-up
    // ones stops at the edits' window, as on a slide – what was typed counts into it.
    const picks: number[] = [];
    while (picks.at(-1) !== 429 && picks.length < 130) {
      const pick = `/api/documents/${document.id}/stock/photos/erfunden-${picks.length}`;
      picks.push((await ctx.request(pick, { method: 'POST' })).status);
    }
    expect(picks.length).toBeLessThanOrEqual(120);
    expect(new Set(picks)).toEqual(new Set([404, 429]));
    ctx.clock.advance(60_000);
    // The picture panel offers what the workspace has; a picture made by the AI needs its key.
    expect(await (await ctx.request(`/api/documents/${document.id}/tools`)).json()).toEqual({
      stockPhotos: false,
      photoSource: null,
      imageGeneration: false,
      imageReferences: false,
    });
    const generated = await ctx.request(`/api/documents/${document.id}/pictures/generate`, {
      method: 'POST',
      json: { prompt: 'Berge im Nebel' },
    });
    expect(generated.status).toBe(400);
    expect(await generated.text()).toContain('keine Bildgenerierung');

    // Who only looks reads; who reviews comments; neither writes.
    const viewer = await member('Vera', 'viewer');
    const reviewer = await member('Rolf', 'reviewer');
    // New, it lies in its maker's own files: nobody else sees it until it goes where they do.
    expect(
      (await ctx.request(`/api/documents/${document.id}`, { cookie: viewer.cookie })).status,
    ).toBe(404);
    const { areas } = (await (
      await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud`)
    ).json()) as { areas: { id: string; root: boolean }[] };
    await ctx.request('/api/cloud/nodes/move', {
      method: 'POST',
      json: { ids: [document.id], areaId: areas.find((area) => area.root)?.id },
    });
    // Made from inside an area (Cloud's „Neu“), it lies there at once – everyone there reads it.
    const inArea = await ctx.request('/api/documents', {
      method: 'POST',
      json: { workspaceId: ctx.workspaceId, areaId: areas.find((area) => area.root)?.id },
    });
    expect(inArea.status).toBe(201);
    const placed = writerDocumentSchema.parse(await inArea.json());
    expect(placed.place).not.toBe('Meine Dateien');
    expect(
      (await ctx.request(`/api/documents/${placed.id}`, { cookie: viewer.cookie })).status,
    ).toBe(200);
    await ctx.request('/api/cloud/nodes/trash', { method: 'POST', json: { ids: [placed.id] } });
    const seen = (await open(viewer.cookie)) as WriterOpened;
    expect(seen.document.permissions).toEqual({
      canEdit: false,
      canComment: false,
      canManage: false,
    });
    expect((await edit([set('w3', 'Nein')], viewer.cookie)).status).toBe(403);
    expect((await edit([set('w3', 'Nein')], reviewer.cookie)).status).toBe(403);
    const answer = (parentId: string, cookie: string) =>
      ctx.request(`/api/documents/${document.id}/comments`, {
        method: 'POST',
        json: { id: crypto.randomUUID(), parentId, body: 'Einverstanden', anchor: null },
        cookie,
      });
    expect((await answer(comment.id, viewer.cookie)).status).toBe(403);
    expect((await answer(comment.id, reviewer.cookie)).status).toBe(201);
    const done = await ctx.request(`/api/document-comments/${comment.id}`, {
      method: 'PATCH',
      json: { status: 'done' },
      cookie: reviewer.cookie,
    });
    expect(writerCommentSchema.parse(await done.json())).toMatchObject({
      status: 'done',
      resolvedBy: { name: 'Rolf' },
    });
    // Reactions as on a slide: one per person, another replaces it, `null` takes it back; who only
    // looks doesn't react.
    const react = (kind: string | null, cookie?: string) =>
      ctx.request(`/api/document-comments/${comment.id}/reaction`, {
        method: 'PUT',
        json: { kind },
        cookie,
      });
    expect((await react('up', viewer.cookie)).status).toBe(403);
    await react('up', reviewer.cookie);
    await react('down');
    const reacted = writerCommentSchema.parse(await (await react('neutral')).json());
    expect(reacted.reactions?.map((each) => [each.author.name, each.kind])).toEqual([
      ['Rolf', 'up'],
      [reacted.author.name, 'neutral'],
    ]);
    await react(null, reviewer.cookie);
    const listed = (await (
      await ctx.request(`/api/documents/${document.id}/comments`)
    ).json()) as WriterComment[];
    expect(listed.find((each) => each.id === comment.id)?.reactions).toHaveLength(1);
    // Where one's caret stands goes to the others who have it open – whoever may open it.
    const presence = (sel: unknown, cookie?: string) =>
      ctx.request(`/api/documents/${document.id}/presence`, {
        method: 'POST',
        json: { sel },
        cookie,
      });
    const caret = { id: 'w1', offset: 2 };
    expect((await presence({ anchor: caret, focus: caret }, viewer.cookie)).status).toBe(204);
    expect((await presence(null)).status).toBe(204);
    expect((await presence({ anchor: caret })).status).toBe(400);
    expect(
      (
        await ctx.request(`/api/document-comments/${comment.id}`, {
          method: 'DELETE',
          cookie: reviewer.cookie,
        })
      ).status,
    ).toBe(403);

    // A comment handed to the AI: who may write, with a key. Its change is one step, a version
    // of its own, heard like anyone's – and taken back and applied again from its card.
    const ask = (commentId: string, cookie?: string) =>
      ctx.request(`/api/documents/${document.id}/ai-proposals`, {
        method: 'POST',
        json: { id: crypto.randomUUID(), commentId },
        cookie,
      });
    expect((await ask(comment.id, reviewer.cookie)).status).toBe(403);
    expect((await ask(comment.id)).status).toBe(409);
    await ctx.request(`/api/workspaces/${ctx.workspaceId}/integrations/keys`, {
      method: 'POST',
      json: { kind: 'ai', provider: 'anthropic', apiKey: 'sk-ant-api03-good-AbCdEfGhIjKlMnOpQrSt' },
    });
    const proposals = async () =>
      writerAiProposalSchema
        .array()
        .parse(await (await ctx.request(`/api/documents/${document.id}/ai-proposals`)).json());
    const versionCount = async () =>
      (await ctx.deps.db.select().from(cloudVersions).where(eq(cloudVersions.nodeId, document.id)))
        .length;
    const texts = async () => ((await open()) as WriterOpened).content.blocks.map(text);
    const ids = async () => ((await open()) as WriterOpened).content.blocks.map((each) => each.id);
    const [textsBefore, idsBefore, versionsBefore] = [
      await texts(),
      await ids(),
      await versionCount(),
    ];
    ai.steps.push([
      {
        type: 'tool_use',
        id: 'toolu_1',
        name: 'edit_document',
        input: {
          changes: [
            { action: 'replace', id: 'w3', text: 'Hallo **große** Welt, 2 * 3' },
            { action: 'insert', id: 'w3', text: 'Erstens' },
            { action: 'insert', id: 'w3', text: 'Zweitens', list: 'bullet' },
            { action: 'delete', id: 'w1' },
            { action: 'delete', id: 'w2' },
          ],
          summary: 'Die Welt ist jetzt groß.',
        },
      } as Anthropic.Beta.BetaContentBlock,
    ]);
    const asked = await ask(comment.id);
    expect(asked.status).toBe(202);
    expect(writerAiProposalSchema.parse(await asked.json()).status).toBe('running');
    await documentAiIdle();
    const [proposal] = await proposals();
    expect(proposal).toMatchObject({
      status: 'applied',
      summary: 'Die Welt ist jetzt groß.',
      commentId: comment.id,
      author: { type: 'ai' },
    });
    // The side bar's „Agenten“ lists one's own asks with their document – nobody else's.
    const asks = async (cookie?: string) =>
      writerAiAskSchema.array().parse(
        await (
          await ctx.request(`/api/workspaces/${ctx.workspaceId}/document-ai-proposals`, {
            cookie,
          })
        ).json(),
      );
    expect(await asks()).toMatchObject([
      { id: proposal!.id, status: 'applied', title: document.title, fileName: document.fileName },
    ]);
    expect(await asks(reviewer.cookie)).toEqual([]);
    // Outside the workspace: 404, as everywhere in it.
    const stranger = await signedInUser(ctx, { name: 'Fremd', email: 'fremd@anders.de' });
    expect(
      (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/document-ai-proposals`, {
          cookie: stranger.cookie,
        })
      ).status,
    ).toBe(404);
    // One left „running“ by a server gone down days ago stays out.
    const old = new Date(ctx.deps.clock.now().getTime() - 2 * 24 * 60 * 60 * 1000);
    const stale = crypto.randomUUID();
    await ctx.deps.db.insert(documentAiProposals).values({
      id: stale,
      documentId: document.id,
      commentId: comment.id,
      createdBy: ctx.ownerId,
      createdAt: old,
      updatedAt: old,
    });
    expect((await asks()).map((each) => each.id)).toEqual([proposal!.id]);
    await ctx.deps.db.delete(documentAiProposals).where(eq(documentAiProposals.id, stale));
    const shown = JSON.stringify(ai.requests.at(-1)?.messages);
    expect(shown).toContain('<p id=\\"w3\\">');
    expect(shown).toContain('Größer denken');
    const changed = (await open()) as WriterOpened;
    expect(changed.content.blocks.map((each) => each.id).slice(0, 1)).toEqual(['w3']);
    const rewritten = changed.content.blocks[0] as WriterParagraphBlock;
    expect(rewritten.runs.map((run) => [run.text, run.bold ?? false])).toEqual([
      ['Hallo ', false],
      ['große', true],
      [' Welt, 2 * 3', false],
    ]);
    expect(changed.content.blocks.slice(1, 3).map(text)).toEqual(['Erstens', 'Zweitens']);
    expect(changed.content.blocks[2]).toMatchObject({ list: { kind: 'bullet' } });
    expect(await versionCount()).toBe(versionsBefore + 1);
    const move = async (action: 'revert' | 'reapply', cookie?: string) =>
      ctx.request(`/api/document-ai-proposals/${proposal!.id}/${action}`, {
        method: 'POST',
        cookie,
      });
    expect((await move('revert', reviewer.cookie)).status).toBe(403);
    expect(writerAiProposalSchema.parse(await (await move('revert')).json()).status).toBe(
      'reverted',
    );
    expect(await texts()).toEqual(textsBefore);
    expect(await ids()).toEqual(idsBefore);
    expect(writerAiProposalSchema.parse(await (await move('reapply')).json()).status).toBe(
      'applied',
    );
    expect((await texts()).slice(0, 3)).toEqual(['Hallo große Welt, 2 * 3', 'Erstens', 'Zweitens']);
    // A call that does not fit is told so and sent again; words alone are its answer.
    ai.steps.push(
      [
        {
          type: 'tool_use',
          id: 'toolu_2',
          name: 'edit_document',
          input: { changes: [{ action: 'delete', id: 'fehlt' }], summary: 'Weg.' },
        } as Anthropic.Beta.BetaContentBlock,
      ],
      [{ type: 'text', text: 'Das passt so.', citations: null } as Anthropic.Beta.BetaContentBlock],
    );
    expect((await ask(comment.id)).status).toBe(202);
    await documentAiIdle();
    expect(JSON.stringify(ai.requests.at(-1)?.messages)).toContain('There is no paragraph');
    expect((await proposals()).map((each) => [each.status, each.summary])).toEqual([
      ['applied', 'Die Welt ist jetzt groß.'],
      ['answered', 'Das passt so.'],
    ]);

    // A file brought along is a document too; deleted in Cloud it lies under „Gelöscht“.
    const brought = await blankOdt(new Date(), { template: 'letter' });
    const imported = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/documents/import?name=Brief.ott`,
      { method: 'POST', body: brought, headers: { 'Content-Length': String(brought.length) } },
    );
    expect(imported.status).toBe(201);
    const letter = writerDocumentSchema.parse(await imported.json());
    expect(letter.fileName).toBe('Brief.odt');
    const refused = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/documents/import?name=Bild.png`,
      { method: 'POST', body: brought, headers: { 'Content-Length': String(brought.length) } },
    );
    expect(refused.status).toBe(400);
    // A text file becomes one without LibreOffice (P7): a paragraph a line, tabs and runs of
    // spaces as typed. RTF went with Microsoft's formats; text not in UTF-8 is refused.
    const importText = (name: string, body: Uint8Array) =>
      ctx.request(`/api/workspaces/${ctx.workspaceId}/documents/import?name=${name}`, {
        method: 'POST',
        body,
        headers: { 'Content-Length': String(body.length) },
      });
    const typed = new TextEncoder().encode('\uFEFFTitel\r\n\r\nA\tB  zwei\n');
    const fromText = await importText('Notiz.txt', typed);
    expect(fromText.status).toBe(201);
    const noteDocument = writerDocumentSchema.parse(await fromText.json());
    expect(noteDocument.fileName).toBe('Notiz.odt');
    const noteContent = (await (await ctx.request(`/api/documents/${noteDocument.id}`)).json()) as {
      content: { blocks: { runs: { text: string }[] }[] };
    };
    expect(
      noteContent.content.blocks.map((block) => block.runs.map((run) => run.text).join('')),
    ).toEqual(['Titel', '', 'A\tB  zwei']);
    for (const [name, body] of [
      ['Brief.rtf', new TextEncoder().encode('{\\rtf1 Hallo}')],
      ['Latin.txt', new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65])],
    ] as const) {
      const response = await importText(name, body);
      expect(response.status).toBe(400);
      expect(await response.text()).toContain(
        name.endsWith('.rtf') ? 'kein Textdokument' : 'kein Text in UTF-8',
      );
    }
    await ctx.request('/api/cloud/nodes/trash', {
      method: 'POST',
      json: { ids: [noteDocument.id] },
    });
    const list = async (scope = '') =>
      (
        (await (
          await ctx.request(`/api/workspaces/${ctx.workspaceId}/documents${scope}`)
        ).json()) as WriterDocument[]
      ).map((each) => each.title);
    expect((await list()).sort()).toEqual(['Bericht', 'Brief']);
    await ctx.request('/api/cloud/nodes/trash', { method: 'POST', json: { ids: [letter.id] } });
    expect(await list()).toEqual(['Bericht']);
    expect((await list('?scope=trash')).sort()).toEqual(['Brief', 'Neues Dokument', 'Notiz']);
    const lost = await ctx.request(`/api/documents/${letter.id}`);
    expect(lost.status).toBe(404);

    // Its pages (W1): without a server Chrome and without LibreOffice no PDF and no pages – a
    // refusal, nothing breaks – but its words are found all the same, read from the file.
    const noPdf = await ctx.request(`/api/documents/${document.id}/pdf`);
    expect(noPdf.status).toBe(400);
    expect(await noPdf.text()).toContain('kein PDF');
    expect((await ctx.request(`/api/cloud/nodes/${document.id}/pages`)).status).toBe(404);
    const saidWithout = (await (
      await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/search?in=text&q=Welt`)
    ).json()) as { nodes: { id: string }[] };
    expect(saidWithout.nodes.map((node) => node.id)).toContain(document.id);

    // With the server Chrome: a real file LibreOffice wrote (head, foot, numbers, a list, a table,
    // a picture) drawn by Writer's print page at its page size, its picture lent while the job
    // runs; the PDF is Cloud's pages and Writer's „Als PDF herunterladen“, made once.
    const jobs: RenderJob[] = [];
    const served: (string | null)[] = [];
    const pdf = makeSlidesPdf([{ texts: [] }, { texts: [] }, { texts: [] }]);
    /** How the next drawings end (none left: drawn): no verdict on the document, asked again. */
    const failures: Error[] = [new RenderTimedOut(30_000)];
    let whole = true;
    const renderer: Renderer = {
      renderSlide: () => Promise.reject(new Error('no slides here')),
      renderSlideStaged: () => Promise.reject(new Error('no slides here')),
      renderPdf: async (job) => {
        const failure = failures.shift();
        if (failure) throw failure;
        if (!whole) return { pdf, refused: [], broken: ['http://eigen-render.localhost/x.png'] };
        jobs.push(job);
        const model = job.model as { pictures: Record<string, string> };
        // Writer's print page and its pictures; a slide's (`/__render/`) are another server's.
        const urls = job.bundle.includes('/__writer/')
          ? [job.bundle, ...Object.values(model.pictures)]
          : [];
        for (const url of urls) {
          const response = await serveDocumentRender(new URL(url));
          served.push(response && `${response.headers.get('content-type')}`);
        }
        return { pdf, refused: [], broken: [] };
      },
      version: () => 'fake',
      stats: () => ({}) as ReturnType<Renderer['stats']>,
      close: async () => {},
    };
    const chrome = await createTestContext({ renderer });
    try {
      const report = new Uint8Array(await readFile(REPORT));
      const brought = await chrome.request(
        `/api/workspaces/${chrome.workspaceId}/documents/import?name=Projektbericht.odt`,
        { method: 'POST', body: report, headers: { 'Content-Length': String(report.length) } },
      );
      const reportDocument = writerDocumentSchema.parse(await brought.json());
      // Its first drawing ran out of time: neither its PDF nor its small picture is remembered
      // as failed (without LibreOffice that was for good) – asked again a while later.
      const pagesOf = () => chrome.request(`/api/cloud/nodes/${reportDocument.id}/pages`);
      expect((await pagesOf()).status).toBe(404);
      await chrome.deps.queue.idle();
      const stateOf = async () => {
        const [node] = await chrome.deps.db
          .select()
          .from(cloudNodes)
          .where(eq(cloudNodes.id, reportDocument.id));
        const [version] = await chrome.deps.db
          .select()
          .from(cloudVersions)
          .where(eq(cloudVersions.id, node!.currentVersionId!));
        return { preview: version!.preview, thumbnail: node!.thumbnail };
      };
      expect((await stateOf()).preview).toBe('none');
      expect((await stateOf()).thumbnail).not.toBe('failed');
      expect(jobs).toHaveLength(0);
      const now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 31_000);
      const pages = await pagesOf();
      clock.mockRestore();
      expect(await pages.json()).toEqual({ pages: 3 });
      expect((await stateOf()).preview).toBe('ready');
      expect(jobs).toHaveLength(1);
      const job = jobs[0] as RenderJob;
      expect(job.bundle).toMatch(
        /^http:\/\/eigen-render\.localhost\/__writer\/page-[0-9a-f]+\.html$/,
      );
      expect(job.size.width).toBeCloseTo(793.7, 1);
      expect(job.size.height).toBeCloseTo(1122.5, 1);
      const model = job.model as { blocks: unknown[]; page: WriterPage; pictures: object };
      expect(model.page).toMatchObject({
        header: 'Stadtwerke | Projektbericht Leitungsbau',
        footer: 'Vertraulich – nur für den internen Gebrauch',
        numbers: true,
      });
      expect(model.blocks.length).toBeGreaterThan(40);
      expect(Object.keys(model.pictures)).toEqual([expect.stringMatching(/^Pictures\/.+\.png$/)]);
      // The page, then the picture – while the job runs; lent no longer after it.
      expect(served).toEqual(['text/html; charset=utf-8', 'image/png']);
      const pictureUrl = Object.values(model.pictures)[0] as string;
      expect(await serveDocumentRender(new URL(pictureUrl))).toBeNull();
      const html = await (await serveDocumentRender(new URL(job.bundle)))!.text();
      const script = /src="([^"]+)"/.exec(html)?.[1] ?? '';
      const bundle = await serveDocumentRender(new URL(script, job.bundle));
      expect(await bundle!.text()).toContain('eigenRender');

      const download = await chrome.request(`/api/documents/${reportDocument.id}/pdf`);
      expect(download.status).toBe(200);
      expect(download.headers.get('content-type')).toBe('application/pdf');
      expect(download.headers.get('content-disposition')).toContain('Projektbericht.pdf');
      expect(new Uint8Array(await download.arrayBuffer())).toEqual(pdf);
      // Its words straight from the file – head and foot too – without drawing anything.
      const said = (await (
        await chrome.request(
          `/api/workspaces/${chrome.workspaceId}/cloud/search?in=text&q=${encodeURIComponent('Brückenstraße Vertraulich')}`,
        )
      ).json()) as { nodes: { id: string }[] };
      expect(said.nodes.map((node) => node.id)).toEqual([reportDocument.id]);
      expect(jobs).toHaveLength(1);

      // A drawing that comes back not whole (a picture did not load) says the same next time:
      // remembered as failed, not asked again.
      whole = false;
      const broken = await chrome.request(
        `/api/workspaces/${chrome.workspaceId}/documents/import?name=Kaputt.odt`,
        { method: 'POST', body: report, headers: { 'Content-Length': String(report.length) } },
      );
      const brokenId = writerDocumentSchema.parse(await broken.json()).id;
      expect((await chrome.request(`/api/cloud/nodes/${brokenId}/pages`)).status).toBe(404);
      await chrome.deps.queue.idle();
      const [brokenNode] = await chrome.deps.db
        .select()
        .from(cloudNodes)
        .where(eq(cloudNodes.id, brokenId));
      const [brokenVersion] = await chrome.deps.db
        .select()
        .from(cloudVersions)
        .where(eq(cloudVersions.id, brokenNode!.currentVersionId!));
      expect(brokenVersion!.preview).toBe('failed');

      // Out of time on every go: failed after the 4th (30, 60, 120 s apart). No Chrome at all
      // (it does not start) is the server's state: never failed, however often.
      whole = true;
      const tryAgain = async (name: string, failing: () => Error) => {
        const brought = await chrome.request(
          `/api/workspaces/${chrome.workspaceId}/documents/import?name=${name}`,
          { method: 'POST', body: report, headers: { 'Content-Length': String(report.length) } },
        );
        const id = writerDocumentSchema.parse(await brought.json()).id;
        await chrome.deps.queue.idle();
        const start = Date.now();
        let at = 0;
        const clock = vi.spyOn(Date, 'now').mockImplementation(() => start + at);
        try {
          for (const wait of [0, 31_000, 62_000, 122_000, 242_000]) {
            at += wait;
            failures.push(failing());
            await chrome.request(`/api/cloud/nodes/${id}/pages`);
          }
        } finally {
          clock.mockRestore();
          failures.length = 0;
        }
        const [node] = await chrome.deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, id));
        const [version] = await chrome.deps.db
          .select()
          .from(cloudVersions)
          .where(eq(cloudVersions.id, node!.currentVersionId!));
        return version!.preview;
      };
      expect(await tryAgain('Langsam.odt', () => new RenderTimedOut(30_000))).toBe('failed');
      expect(
        await tryAgain(
          'OhneChrome.odt',
          () => new RenderUnavailable('Chrome could not be started'),
        ),
      ).toBe('none');

      // Without LibreOffice (P7) Cloud shows a sheet's tables, a text file and a presentation
      // that is no deck through the server Chrome: tables and text printed as Writer prints, the
      // presentation by the slide renderer – its stand-ins under a scratch deck, gone after. A
      // sheet it cannot draw whole shows the picture the file carries of itself.
      const cloudFile = async (name: string, body: Uint8Array) => {
        const response = await chrome.request(
          `/api/workspaces/${chrome.workspaceId}/cloud/files?name=${encodeURIComponent(name)}`,
          {
            method: 'POST',
            body,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(body.length),
            },
          },
        );
        expect(response.status, await response.clone().text()).toBeLessThan(300);
        const id = ((await response.json()) as { node: { id: string } }).node.id;
        await chrome.deps.queue.idle();
        return id;
      };
      const pagesOfFile = async (id: string) =>
        (await chrome.request(`/api/cloud/nodes/${id}/pages`)).json();
      const sheet = await odsFromCsv('Posten,Q1\nMiete,12000\n');
      jobs.length = 0;
      expect(await pagesOfFile(await cloudFile('Budget.ods', sheet))).toEqual({ pages: 3 });
      const sheetJob = jobs.at(-1) as RenderJob;
      expect(sheetJob.bundle).toContain('/__writer/page-');
      expect(JSON.stringify(sheetJob.model)).toContain('Miete');
      expect(sheetJob.size.width).toBeCloseTo(793.7, 1);
      const text = new TextEncoder().encode('Erste Zeile\nZweite Zeile\n');
      expect(await pagesOfFile(await cloudFile('Notiz.txt', text))).toEqual({ pages: 3 });
      expect(JSON.stringify((jobs.at(-1) as RenderJob).model)).toContain('Zweite Zeile');
      const demo = new Uint8Array(await readFile(DEMO));
      const before = jobs.length;
      expect(await pagesOfFile(await cloudFile('Fremd.odp', demo))).toEqual({ pages: 3 });
      expect(jobs).toHaveLength(before + 1);
      expect((jobs.at(-1) as RenderJob).bundle).toContain('/__render/page-');
      const decksDir = await readdir(path.join(chrome.blobsDir, 'decks')).catch(() => []);
      expect(decksDir.filter((name) => name.startsWith('scratch-'))).toEqual([]);
      whole = false;
      const zip = await JSZip.loadAsync(sheet);
      zip.file('Thumbnails/thumbnail.png', await createCanvas(8, 6).encode('png'));
      const withPicture = await zip.generateAsync({ type: 'uint8array' });
      expect(await pagesOfFile(await cloudFile('Bild.ods', withPicture))).toEqual({ pages: 1 });
    } finally {
      await chrome.cleanup();
    }
  });

  it('opens a Markdown file as it is: its lines are paragraphs, a step writes them back byte for byte around them, ids stay with the version, the AI writes lines of Markdown', async () => {
    const source = '# Titel\r\n\r\nEin **Absatz**.\r\n- eins\r\n';
    const bytes = new TextEncoder().encode(source);
    const brought = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/documents/import?name=Notizen.md`,
      { method: 'POST', body: bytes, headers: { 'Content-Length': String(bytes.length) } },
    );
    expect(brought.status).toBe(201);
    const document = writerDocumentSchema.parse(await brought.json());
    expect(document).toMatchObject({ title: 'Notizen', fileName: 'Notizen.md' });
    const listed = (await (
      await ctx.request(`/api/workspaces/${ctx.workspaceId}/documents`)
    ).json()) as WriterDocument[];
    expect(listed.map((each) => each.fileName)).toContain('Notizen.md');

    const open = async () =>
      writerOpenedSchema.parse(await (await ctx.request(`/api/documents/${document.id}`)).json());
    const first = await open();
    expect(first.content.blocks.map((block) => [block.id, text(block)])).toEqual([
      ['L1', '# Titel'],
      ['L2', ''],
      ['L3', 'Ein **Absatz**.'],
      ['L4', '- eins'],
    ]);
    const edit = async (operations: unknown[]) =>
      writerEditResultSchema.parse(
        await (
          await ctx.request(`/api/documents/${document.id}/edits`, {
            method: 'POST',
            json: { operations, clientEditId: crypto.randomUUID() },
          })
        ).json(),
      );
    const line = (value: string) => ({ kind: 'text', runs: [{ text: value, bold: true }] });
    const done = await edit([
      { type: 'setParagraph', id: 'L4', paragraph: line('- zwei') },
      { type: 'insertParagraph', id: 'pneu', afterId: 'L1', paragraph: line('Unter dem Titel') },
      {
        type: 'insertPicture',
        id: 'pbild',
        afterId: 'L1',
        picture: { path: 'x', width: 1, height: 1 },
      },
    ]);
    expect(done.dropped).toEqual([2]);
    const file = await ctx.request(`/api/cloud/nodes/${document.id}/content`);
    expect(await file.text()).toBe(
      '# Titel\r\nUnter dem Titel\r\n\r\nEin **Absatz**.\r\n- zwei\r\n',
    );
    // The new line keeps the id it was sent with, read again from the version.
    const now = await open();
    expect(now.content.blocks.map((block) => block.id)).toEqual(['L1', 'pneu', 'L2', 'L3', 'L4']);
    expect(
      (
        await ctx.request(`/api/documents/${document.id}/pictures`, {
          method: 'POST',
          body: new Uint8Array([137, 80, 78, 71]),
          headers: { 'Content-Type': 'image/png' },
        })
      ).status,
    ).toBe(400);

    // A drawing by hand at the foot: its fences reach the AI, its strokes do not.
    const plain = (value: string) => ({ kind: 'text', runs: [{ text: value }] });
    await edit([
      { type: 'insertParagraph', id: 'pink1', afterId: 'L4', paragraph: plain('```ink 300') },
      {
        type: 'insertParagraph',
        id: 'pink2',
        afterId: 'pink1',
        paragraph: plain('pen text 4 11 22 33 44'),
      },
      {
        type: 'insertParagraph',
        id: 'pink4',
        afterId: 'pink2',
        paragraph: plain('text abc Milch / Eier'),
      },
      { type: 'insertParagraph', id: 'pink3', afterId: 'pink4', paragraph: plain('```') },
    ]);
    // The AI reads and writes the lines as they stand in the file, signs and all.
    await ctx.request(`/api/workspaces/${ctx.workspaceId}/integrations/keys`, {
      method: 'POST',
      json: { kind: 'ai', provider: 'anthropic', apiKey: 'sk-ant-api03-good-AbCdEfGhIjKlMnOpQrSt' },
    });
    ai.steps = [
      [
        {
          type: 'tool_use',
          id: 'call_1',
          name: 'edit_document',
          input: {
            changes: [{ action: 'replace', id: 'L3', text: 'Ein **neuer** Absatz.' }],
            summary: 'Neu.',
          },
        } as Anthropic.Beta.BetaContentBlock,
      ],
    ];
    const commented = writerCommentSchema.parse(
      await (
        await ctx.request(`/api/documents/${document.id}/comments`, {
          method: 'POST',
          json: {
            id: crypto.randomUUID(),
            parentId: null,
            body: 'Neuer machen',
            anchor: { paragraphId: 'L3', start: 0, end: 3, quote: 'Ein' },
          },
        })
      ).json(),
    );
    const asked = await ctx.request(`/api/documents/${document.id}/ai-proposals`, {
      method: 'POST',
      json: { id: crypto.randomUUID(), commentId: commented.id },
    });
    expect(asked.status).toBe(202);
    await documentAiIdle();
    expect(JSON.stringify(ai.requests.at(-1))).toContain('<p id=\\"L3\\">Ein **Absatz**.</p>');
    expect(JSON.stringify(ai.requests.at(-1))).toContain('```ink 300');
    expect(JSON.stringify(ai.requests.at(-1))).not.toContain('11 22 33 44');
    // What the handwriting says (its `text` line) is read like the page's words.
    expect(JSON.stringify(ai.requests.at(-1))).toContain('text abc Milch / Eier');
    // A ```ink line inside another code block is that block's text, not a drawing.
    const fenced = [
      '```md',
      '```ink',
      'pen text 4 1 2',
      '```',
      '```ink 300',
      'pen text 4 1 2',
      '```',
      // Ink over the text (no room of its own) – strokes all the same.
      '```ink 0',
      'draw pen text 4 1 -2 0',
      '```',
    ];
    expect([...inkStrokeLines(fenced)]).toEqual([5, 8]);
    expect(text((await open()).content.blocks[3])).toBe('Ein **neuer** Absatz.');
    // Ink over the text stays with the paragraph after it, whatever the AI sends.
    const page = ['# A', '```ink 0', 'draw pen text 4 1 2 0', '```', '', 'Milch', '', 'Ende'].map(
      (line, index) => ({
        type: 'paragraph',
        id: `K${index}`,
        kind: 'text',
        runs: [{ text: line }],
      }),
    ) as unknown as Parameters<typeof keepInkWithItsText>[0];
    const ids = (changes: ReturnType<typeof keepInkWithItsText>) =>
      changes.map((change) => `${change.action} ${change.id}${change.before ? ' before' : ''}`);
    // Its paragraph deleted: the drawing, strokes and all, goes with it.
    expect(ids(keepInkWithItsText(page, [{ action: 'delete', id: 'K5' }]))).toEqual([
      'delete K5',
      'delete K1',
      'delete K2',
      'delete K3',
    ]);
    // A fence line deleted: the whole drawing, once – no stroke left as text.
    expect(ids(keepInkWithItsText(page, [{ action: 'delete', id: 'K3' }]))).toEqual([
      'delete K1',
      'delete K2',
      'delete K3',
    ]);
    // Put in between (after the fence, before its paragraph): above the drawing.
    expect(
      ids(
        keepInkWithItsText(page, [
          { action: 'insert', id: 'K3', text: 'x' },
          { action: 'insert', id: 'K5', before: true, text: 'y' },
          { action: 'insert', id: 'K5', text: 'z' },
        ]),
      ),
    ).toEqual(['insert K1 before', 'insert K1 before', 'insert K5']);
    expect(() => keepInkWithItsText(page, [{ action: 'replace', id: 'K1', text: 'x' }])).toThrow(
      /fence/,
    );
    // Sent back as it is: nothing to do. The handwriting's words are no fence.
    expect(keepInkWithItsText(page, [{ action: 'replace', id: 'K1', text: '```ink 0' }])).toEqual(
      [],
    );
    const said = ['```ink 0', 'draw pen text 4 1 2 0', 'text Milch', '```', 'Milch'].map(
      (line, index) => ({
        type: 'paragraph',
        id: `T${index}`,
        kind: 'text',
        runs: [{ text: line }],
      }),
    ) as unknown as Parameters<typeof keepInkWithItsText>[0];
    expect(ids(keepInkWithItsText(said, [{ action: 'delete', id: 'T2' }]))).toEqual(['delete T2']);
    expect(
      ids(keepInkWithItsText(said, [{ action: 'replace', id: 'T2', text: 'text Brot' }])),
    ).toEqual(['replace T2']);
    // A line rewritten (deleted, written anew after the blank or the fence) while the drawing goes
    // with it: the new line where it was asked, or after the nearest line that stays – applied.
    const rewritten = keepInkWithItsText(page, [
      { action: 'delete', id: 'K5' },
      { action: 'insert', id: 'K4', text: 'Brot' },
      { action: 'insert', id: 'K3', text: 'Käse' },
    ]);
    expect(ids(rewritten)).toEqual([
      'delete K5',
      'insert K4',
      'insert K0',
      'delete K1',
      'delete K2',
      'delete K3',
    ]);
    expect(planChanges(page, rewritten, true).operations).toHaveLength(6);
    // A page of a drawing and its line alone, the line deleted: the drawing goes, the line stays
    // empty (a page keeps a paragraph).
    const alone = keepInkWithItsText(said, [{ action: 'delete', id: 'T4' }]);
    expect(ids(alone)).toEqual(['replace T4', 'delete T0', 'delete T1', 'delete T2', 'delete T3']);
    expect(() => planChanges(said, alone, true)).not.toThrow();
    // ```ink 0 inside another code block is that block's text, no drawing.
    const quoted = ['````md', '```ink 0', '```', '````', 'Milch'].map((line, index) => ({
      type: 'paragraph',
      id: `Q${index}`,
      kind: 'text',
      runs: [{ text: line }],
    })) as unknown as Parameters<typeof keepInkWithItsText>[0];
    expect(ids(keepInkWithItsText(quoted, [{ action: 'delete', id: 'Q4' }]))).toEqual([
      'delete Q4',
    ]);
  });

  it('has a page open live: one shared document per page, typing written into the file as line steps, the file changed elsewhere merged in, the same document again after a restart', async () => {
    const source = '# Titel\n\nErster Absatz.\n\n- eins\n- zwei\n\nEnde\n';
    const bytes = new TextEncoder().encode(source);
    const brought = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/documents/import?name=Seite.md`,
      { method: 'POST', body: bytes, headers: { 'Content-Length': String(bytes.length) } },
    );
    const page = writerDocumentSchema.parse(await brought.json());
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
    // once); a caret without its tab is refused.
    const here = new Awareness(browser);
    here.setLocalStateField('user', { name: 'Anna' });
    const caret = (tab?: string) =>
      ctx.request(`/api/documents/${page.id}/page/awareness`, {
        method: 'POST',
        json: { update: toBase64(encodeAwarenessUpdate(here, [browser.clientID])), tab },
      });
    expect((await caret()).status).toBe(400);
    expect((await caret('tab0000000000001')).status).toBe(204);
    const later = new Awareness(new Y.Doc());
    applyAwarenessUpdate(
      later,
      fromBase64((await sync({ lineage: null, sv: '' })).awareness!),
      'server',
    );
    expect(later.getStates().get(browser.clientID)).toEqual({ user: { name: 'Anna' } });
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
    const step = await ctx.request(`/api/documents/${page.id}/edits`, {
      method: 'POST',
      json: {
        operations: [
          {
            type: 'setParagraph',
            id: 'L8',
            paragraph: { kind: 'text', runs: [{ text: 'Schluss' }] },
          },
        ],
        clientEditId: crypto.randomUUID(),
      },
    });
    expect(step.status).toBe(200);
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
    expect(await content()).toBe(
      'Neuer Titel\n\nErster Absatz, getippt.\n\n- eins\n- zwei\n\nSchluss\n',
    );
  });
});
