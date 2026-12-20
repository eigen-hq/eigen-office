import { cloudPaths } from '@slider/shared';
import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiDownload } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ArrowSquareOutIcon, DownloadSimpleIcon, GraphIcon } from '@phosphor-icons/react';

const titleOf = (name: string) => name.replace(/\.diagram$/i, '');

/**
 * A diagram file put on the page: its name, as a file of Cloud's – its ⋯ and a right click offer
 * „Öffnen“ (the file in Cloud) and „Herunterladen“ where it stands. Read only, a click opens it; on
 * a page one may change a click picks it (⌫ takes it off the page, the file stays), a double click
 * or „Öffnen“ opens it.
 */
export function DiagramEmbed({ id, name }: { id: string; name: string }) {
  const host = usePageHost();
  const navigate = useNavigate();
  const { editable, picked, pick } = useBlockPick();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const href = host.linkTo('file', id, name);
  const title = titleOf(name);

  const actions: MenuAction[] = [
    { label: 'Öffnen', icon: <ArrowSquareOutIcon />, onSelect: () => void navigate(href) },
    {
      label: 'Herunterladen',
      icon: <DownloadSimpleIcon />,
      onSelect: () =>
        void apiDownload(cloudPaths.content(id, null, true), `${title}.diagram`).catch(
          (error: unknown) =>
            host.notify(
              error instanceof Error ? error.message : 'Download fehlgeschlagen',
              'danger',
            ),
        ),
    },
  ];
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setMenuAt({ x: event.clientX, y: event.clientY });
  };

  const captionInside = (
    <>
      <GraphIcon className="size-4 shrink-0" />
      <span className="truncate">{title}</span>
    </>
  );
  // Read only, the name is the way to the file.
  const caption = editable ? (
    <span className="page-diagram-embed-caption">{captionInside}</span>
  ) : (
    <Link to={href} className="page-diagram-embed-caption" aria-label={`${title} öffnen`}>
      {captionInside}
    </Link>
  );
  const more = (
    // Its own clicks: neither a pick of the block nor a way into the editor.
    <span
      className="page-diagram-embed-tools"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {editable && (
        <Link to={href} className="page-diagram-embed-open">
          Öffnen
        </Link>
      )}
      <ActionMenu
        label={`Aktionen für „${title}“`}
        actions={actions}
        triggerSize="icon-sm"
        triggerClassName="page-diagram-embed-more"
      />
    </span>
  );

  return (
    <div
      className={cn(
        'page-diagram-embed',
        !editable && 'page-diagram-embed-read',
        picked && 'page-picked',
      )}
      onClick={editable ? pick : undefined}
      onDoubleClick={editable ? () => void navigate(href) : undefined}
      onContextMenu={onContextMenu}
    >
      <span className="page-diagram-embed-foot">
        {caption}
        {more}
      </span>
      {menuAt && (
        <ActionContextMenu
          label={`Aktionen für „${title}“`}
          actions={actions}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>
  );
}
