import type { ReactNode } from 'react';
import { cloudFileType } from '@slider/shared';
import { NAMED, namedHref, type Named, type NamedKind } from '../lib/named';
import { FileIcon } from './FileIcon';
import { InlineButton, Link } from '@/components/ui/link';
import { cn } from '@/lib/utils';
import {
  FolderIcon,
  PresentationIcon,
  UsersFourIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

const NAMED_ICONS: Record<Exclude<NamedKind, 'file'>, PhosphorIcon> = {
  folder: FolderIcon,
  area: UsersFourIcon,
  presentation: PresentationIcon,
};

export function NamedIcon({ named, size = 20 }: { named: Named; size?: 20 | 32 }) {
  if (named.kind === 'file')
    return <FileIcon kind="file" type={cloudFileType(named.name)} size={size} />;
  const Glyph = NAMED_ICONS[named.kind];
  return (
    <Glyph className={cn('shrink-0 text-muted-foreground', size === 32 ? 'size-6' : 'size-4')} />
  );
}

// `Link` and `InlineButton` bring no focus ring of their own.
const LINK =
  'rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none';

/**
 * A run of an answer's text, what it names as links: `onOpen` decides where (Cloud: a file's
 * details beside); without it each is a link to where it opens (`namedHref` – the chats).
 */
export function WithNamed({
  text,
  workspaceId,
  onOpen,
}: {
  text: string;
  workspaceId: string;
  onOpen?: ((named: Named) => void) | undefined;
}) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(NAMED)) {
    parts.push(text.slice(at, match.index));
    at = match.index + match[0].length;
    const named: Named = { kind: match[1] as NamedKind, id: match[2]!, name: match[3]!.trim() };
    parts.push(
      onOpen ? (
        <InlineButton key={match.index} onPress={() => onOpen(named)} className={LINK}>
          {named.name}
        </InlineButton>
      ) : (
        <Link key={match.index} href={namedHref(workspaceId, named)} className={LINK}>
          {named.name}
        </Link>
      ),
    );
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}
