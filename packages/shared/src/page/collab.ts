import type { Node as PMNode } from '@tiptap/pm/model';
import {
  prosemirrorToYXmlFragment,
  updateYFragment,
  yXmlFragmentToProseMirrorRootNode,
} from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { z } from 'zod';
import { backgroundOf, pageBackground, withBackground, type PageBackground } from './background';
import { PAGE_SCHEMA_VERSION, pageSchema } from './schema';
import type { Line } from './units';
import { mergeFile, readPage, writePage } from './write';

/*
 * A page open is one Yjs document shared by everyone on it (the browser's editor binds to it,
 * the server keeps it and writes the file from it – `apps/api/src/services/page-live.ts`). Its
 * nodes lie in one XML fragment, as Tiptap's Collaboration has them.
 */

/** The fragment the page's nodes lie in (Tiptap's Collaboration `field`). */
export const PAGE_FIELD = 'default';

/** Sent along: a browser on another schema reloads instead of writing nodes the server lacks. */
export { PAGE_SCHEMA_VERSION };

export const pageFragment = (doc: Y.Doc) => doc.getXmlFragment(PAGE_FIELD);

/** The page as nodes, read from its Yjs document. */
export const pageOfY = (doc: Y.Doc): PMNode =>
  yXmlFragmentToProseMirrorRootNode(pageFragment(doc), pageSchema);

/** An empty Yjs document filled with the page (the server's first, once per page). */
export function seedY(page: PMNode, origin: unknown = 'seed'): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => prosemirrorToYXmlFragment(page, pageFragment(doc)), origin);
  return doc;
}

/**
 * The Yjs document made to say `page`, changing only what differs (a block someone else changed
 * in the file; what is typed elsewhere in the page stays and merges).
 */
export function setPageY(doc: Y.Doc, page: PMNode, origin: unknown): void {
  doc.transact(() => {
    updateYFragment(doc, pageFragment(doc), page, { mapping: new Map(), isOMark: new Map() });
  }, origin);
}

/** What is the page's beside its nodes: its background. */
const pageSettings = (doc: Y.Doc) => doc.getMap<string>('page');

export const backgroundOfY = (doc: Y.Doc): PageBackground =>
  pageBackground(pageSettings(doc).get('background'));

/** Changes nothing where the page has it already. */
export function setBackgroundY(doc: Y.Doc, background: PageBackground, origin?: unknown): void {
  if (backgroundOfY(doc) === background) return;
  doc.transact(() => pageSettings(doc).set('background', background), origin);
}

/** Told as the page's background changes, by anyone; returns how to stop. */
export function watchBackgroundY(doc: Y.Doc, changed: () => void): () => void {
  const settings = pageSettings(doc);
  settings.observe(changed);
  return () => settings.unobserve(changed);
}

/** The Yjs document of a page read from its file for the first time. */
export function seedFileY(lines: readonly Line[], origin: unknown): Y.Doc {
  const doc = seedY(readPage(lines), origin);
  setBackgroundY(doc, backgroundOf(lines), origin);
  return doc;
}

/** The page's file as its Yjs document has it, measured against the file it was read from. */
export const fileOfY = (doc: Y.Doc, base: readonly Line[]): Line[] =>
  withBackground(writePage(base, pageOfY(doc)), backgroundOfY(doc));

/** The file changed elsewhere since `base` read into the page: what is typed or picked in it stays. */
export function mergeFileY(
  doc: Y.Doc,
  base: readonly Line[],
  next: readonly Line[],
  origin: unknown,
): void {
  setPageY(doc, mergeFile(base, next, pageOfY(doc)), origin);
  const background = backgroundOf(next);
  if (background !== backgroundOf(base)) setBackgroundY(doc, background, origin);
}

/** Bytes as text for JSON (an update, a state vector). */
export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let at = 0; at < raw.length; at += 1) bytes[at] = raw.charCodeAt(at);
  return bytes;
}

const base64 = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/);
const lineage = z.string().regex(/^[0-9a-f-]{36}$/);

/** What the browser asks for when it (re)connects: what it has, in which lineage. */
export const pageSyncRequestSchema = z.object({
  lineage: lineage.nullable(),
  /** Its state vector (base64); empty for a document it does not have yet. */
  sv: base64(1024 * 1024),
});
export type PageSyncRequest = z.infer<typeof pageSyncRequestSchema>;

/** The largest update sent at once, as base64 (a drawing's strokes are long). */
export const MAX_PAGE_UPDATE_CHARS = 11 * 1024 * 1024;

export interface PageSyncAnswer {
  lineage: string;
  /** What it lacks (base64); the whole document where the lineage differs (`reset`). */
  update: string;
  /** The server's state vector (base64): what the browser has beyond it it sends. */
  sv: string;
  reset: boolean;
  schema: number;
  /** Where the others are in it now (a Yjs awareness update, base64), if anyone is. */
  awareness?: string;
}

/** Typed into the page (base64 Yjs update), in that lineage. */
export const pageUpdateInputSchema = z.object({
  lineage,
  update: base64(MAX_PAGE_UPDATE_CHARS),
  /** The sending Yjs client, so its own update coming back is known. */
  client: z.number().int().nonnegative(),
});
export type PageUpdateInput = z.infer<typeof pageUpdateInputSchema>;

/** Where one is in the page (y-protocols awareness update, base64). */
/** One open page in one browser tab (`PageCollab`): its carets go when its live stream ends. */
export const pageTabSchema = z.string().regex(/^[0-9a-z]{8,32}$/);
export const pageAwarenessInputSchema = z.object({ update: base64(64 * 1024), tab: pageTabSchema });

/** A Startseite's document made in the browser before its file (`PageLive.adopt`). */
export const pageAdoptInputSchema = z.object({ lineage, state: base64(MAX_PAGE_UPDATE_CHARS) });
