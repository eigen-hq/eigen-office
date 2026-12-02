import type { ParsedShareLink, ShareLinkKind } from '@slider/shared';
import type { Config } from '../config';
import type { Logger } from '../logger';
import { DirectUrlAdapter } from './direct-url';
import { dnsLookup, type FetchLike, type LookupAll, type SafeFetchOptions } from './safe-fetch';

/** A file in a cloud source, as resolved from a share link. */
export interface RemoteFile {
  /** Stable provider reference: the final URL of a plain link. */
  ref: string;
  fileName: string;
  sizeBytes: number;
  /** WebDAV or HTTP ETag/Last-Modified; `null` when the source offers none. */
  changeToken: string | null;
  /** Where the file opens in the browser, if the source tells. */
  webUrl?: string;
  /** Bytes already fetched while resolving, so `download` does not fetch twice. */
  bytes?: Uint8Array;
}

/** Who is importing. */
export interface SourceContext {
  userId: string;
}

/**
 * Where decks come from besides direct upload (BER-92): plain links. A pull
 * compares `getChangeToken` to decide whether a new revision is needed.
 */
export interface SourceAdapter {
  resolve(link: ParsedShareLink, context: SourceContext): Promise<RemoteFile>;
  download(file: RemoteFile, context: SourceContext): Promise<Uint8Array>;
  getChangeToken(file: RemoteFile, context: SourceContext): Promise<string>;
  /**
   * Who worked on the file, by display name, most recent first (`decks.source_contributors`).
   * May repeat names; see {@link readContributors}.
   */
  listContributors?(file: RemoteFile, context: SourceContext): Promise<string[]>;
}

/** Service accounts that save files on nobody's behalf. */
const SYSTEM_ACCOUNTS = new Set(['system account', 'sharepoint app', 'systemkonto']);

/** Names in first-seen order, once each (ignoring case), without blanks and service accounts. */
export function uniqueContributors(names: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const raw of names) {
    const name = raw?.trim();
    const key = name?.toLowerCase();
    if (!name || !key || seen.has(key) || SYSTEM_ACCOUNTS.has(key)) continue;
    seen.add(key);
    list.push(name);
  }
  return list;
}

/**
 * {@link SourceAdapter.listContributors}, cleaned up. Best effort: `null` when the source cannot
 * tell (no such call, no access to the version history, offline) – the deck still imports.
 */
export async function readContributors(
  adapter: SourceAdapter,
  file: RemoteFile,
  context: SourceContext,
  log?: Logger,
): Promise<string[] | null> {
  if (!adapter.listContributors) return null;
  try {
    return uniqueContributors(await adapter.listContributors(file, context));
  } catch (error) {
    log?.warn(`Contributors of a linked file not readable: ${String(error)}`);
    return null;
  }
}

export type SourceAdapters = Record<ShareLinkKind, SourceAdapter>;

export interface SourceAdapterDeps {
  config: Pick<Config, 'maxUploadBytes'>;
  log?: Logger;
  /** Injected for tests; defaults to the global `fetch` and DNS. */
  fetch?: FetchLike;
  lookup?: LookupAll;
}

export function createSourceAdapters({
  config,
  fetch = globalThis.fetch,
  lookup = dnsLookup,
}: SourceAdapterDeps): SourceAdapters {
  const http: SafeFetchOptions = { fetch, lookup, maxBytes: config.maxUploadBytes };
  return {
    url: new DirectUrlAdapter(http),
  };
}

