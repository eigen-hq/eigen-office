import { Link } from 'react-router';
import type { PageLinkKind } from '@slider/shared/page';
import { usePageHost } from './PageHost';
import {
  FileTextIcon,
  FilesIcon,
  FolderIcon,
  PresentationIcon,
  UsersIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

const ICONS: Record<PageLinkKind, PhosphorIcon> = {
  file: FilesIcon,
  folder: FolderIcon,
  area: UsersIcon,
  presentation: PresentationIcon,
};

const PAGE = /\.(md|markdown)$/i;

/**
 * A file, folder, area or presentation named in a page: its icon and name, a link to it. On a
 * line of its own it is a page under this one and drawn as a row (`page.css`). The link keeps the
 * file's whole name (where it opens goes by it); a page shows its title, without the ending.
 */
export function PageLinkChip({
  kind,
  target,
  name,
}: {
  kind: PageLinkKind;
  target: string;
  name: string;
}) {
  const { linkTo, nameOf } = usePageHost();
  const page = kind === 'file' && PAGE.test(name);
  const shown = (kind === 'file' && nameOf?.(target)) || name;
  const Glyph = page ? FileTextIcon : ICONS[kind];
  return (
    <Link
      to={linkTo(kind, target, name)}
      className="page-link-chip"
      data-kind={kind}
      // The editor's selection is not moved into it: a click opens it.
      contentEditable={false}
      draggable={false}
    >
      <Glyph className="size-4" />
      <span>{page ? shown.replace(PAGE, '') : shown}</span>
    </Link>
  );
}
