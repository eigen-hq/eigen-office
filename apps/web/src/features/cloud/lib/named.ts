import { isWriterMarkdown, type CloudAgentDetail } from '@slider/shared';
import { routes } from '@/lib/routes';

/** What an answer names with a link: `[[file:id|Name]]`, folders, areas and presentations alike. */
// The end also as „]}“: the model slips there now and then, and the id would show bare.
export const NAMED = /\[\[(file|folder|area|presentation):([0-9a-f-]{36})\|([^\]\n}]+)\][\]}]/g;
export type NamedKind = 'file' | 'folder' | 'area' | 'presentation';
export interface Named {
  kind: NamedKind;
  id: string;
  name: string;
}

const namedIn = (text: string): Named[] =>
  [...text.matchAll(NAMED)].map((match) => ({
    kind: match[1] as NamedKind,
    id: match[2]!,
    name: match[3]!.trim(),
  }));

/** As it is copied: the names, without the marks around them. */
export const plainNamed = (text: string) => text.replace(NAMED, '$3');

/** All the answers named, newest first, each once. */
export function namedBy(agent: CloudAgentDetail): Named[] {
  const seen = new Set<string>();
  return agent.chats
    .flatMap((chat) => chat.messages)
    .filter((each) => each.role === 'assistant')
    .reverse()
    .flatMap((each) => namedIn(each.text))
    .filter((named) => !seen.has(named.id) && seen.add(named.id));
}

/**
 * Where a file opens from a link, as Cloud opens it: a page where it is read and written, any
 * other file as its details in Cloud.
 */
export const fileHref = (workspaceId: string, file: { id: string; name: string }) =>
  isWriterMarkdown(file.name)
    ? routes.cloudPage(workspaceId, file.id)
    : routes.cloudFile(workspaceId, file.id);

/**
 * Where what an answer named opens: a file as Cloud opens it (`fileHref`), the rest as its page; a
 * presentation (named before they left) as a file's details.
 */
export const namedHref = (workspaceId: string, named: Named) =>
  named.kind === 'file'
    ? fileHref(workspaceId, named)
    : named.kind === 'folder'
      ? routes.cloudFolder(workspaceId, named.id)
      : named.kind === 'area'
        ? routes.cloudAreaStart(workspaceId, named.id)
        : routes.cloudFile(workspaceId, named.id);
