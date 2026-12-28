import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { PageLinkKind } from '@slider/shared/page';
import { useRowMenu } from '@/hooks/use-row-menu';
import { usePageHost } from './PageHost';
import { usePageLooks } from './usePageLooks';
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
  const shown = nameOf(target) || name;
  const Glyph = page ? FileTextIcon : ICONS[kind];
  const href = linkTo(kind, target, name);
  const link = (menu?: ReturnType<typeof useRowMenu>['props']) => (
    <Link
      {...menu}
      to={href}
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
  return page ? (
    <WithPageMenu id={target} name={name} href={href}>
      {link}
    </WithPageMenu>
  ) : (
    link()
  );
}

/** A page's link: a right click offers to show it as a widget (the user, 2026-12-25). */
function WithPageMenu({
  id,
  name,
  href,
  children,
}: {
  id: string;
  name: string;
  href: string;
  children: (menu: ReturnType<typeof useRowMenu>['props']) => ReactNode;
}) {
  const { LinkedPage } = usePageHost();
  const { at, close, props } = useRowMenu();
  const actions = usePageLooks('link', href);
  return (
    <>
      {children(props)}
      <LinkedPage
        id={id}
        name={name}
        href={href}
        size={null}
        actions={actions}
        at={at}
        onClose={close}
      />
    </>
  );
}
