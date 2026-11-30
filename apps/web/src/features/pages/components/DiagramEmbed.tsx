import { cloudPaths } from '@slider/shared';
import type { NodeKey } from 'lexical';
import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { DiagramPreview } from '@/features/diagrams';
import { useDiagram } from '@/lib/api';
import { ApiError, apiDownload } from '@/lib/api-client';
import { cn, ContextMenu, Icon, Menu, type MenuAction } from '@/ui';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';

const titleOf = (name: string) => name.replace(/\.diagram$/i, '');

/**
 * A diagram on the page, drawn as it is now – the page's own (drawn on it, it is no file among the
 * files), so its ⋯ and a right click offer „Öffnen“ and „Herunterladen“ where it stands. Read only, a
 * click opens it; on a page one may change a click picks it (⌫ takes it off the page, the file stays), a
 * double click or „Öffnen“ opens it in its editor. What cannot be shown (gone, not one's to see)
 * says so where it stands.
 */
export function DiagramEmbed({
  id,
  name,
  nodeKey,
}: {
  id: string;
  name: string;
  nodeKey: NodeKey;
}) {
  const host = usePageHost();
  const navigate = useNavigate();
  const { editable, picked, pick } = useBlockPick(nodeKey);
  const opened = useDiagram(id);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const href = host.linkTo('file', id, name);
  const status = opened.error instanceof ApiError ? opened.error.status : opened.error ? 0 : null;
  const title = opened.data?.file.title ?? titleOf(name);
  const empty = opened.data && opened.data.diagram.nodes.length === 0;

  const actions: MenuAction[] = [
    { label: 'Öffnen', icon: 'openInNew', onSelect: () => void navigate(href) },
    ...(status === null
      ? [
          {
            label: 'Herunterladen',
            icon: 'download' as const,
            onSelect: () =>
              void apiDownload(cloudPaths.content(id, null, true), `${title}.diagram`).catch(
                (error: unknown) =>
                  host.notify(
                    error instanceof Error ? error.message : 'Download fehlgeschlagen',
                    'danger',
                  ),
              ),
          },
        ]
      : []),
  ];
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setMenuAt({ x: event.clientX, y: event.clientY });
  };

  const body =
    status !== null ? (
      <p className="page-diagram-embed-note">
        <Icon name="warning" size={16} />
        {status === 404
          ? 'Dieses Diagramm gibt es nicht mehr.'
          : status === 403
            ? 'Dieses Diagramm ist nicht für dich freigegeben.'
            : 'Das Diagramm ließ sich nicht laden.'}
      </p>
    ) : !opened.data ? (
      <div className="page-diagram-embed-wait" />
    ) : empty ? (
      <p className="page-diagram-embed-note">Noch leer – öffne es zum Zeichnen.</p>
    ) : (
      <DiagramPreview diagram={opened.data.diagram} maxHeight={520} />
    );

  const caption = (
    <span className="page-diagram-embed-caption">
      <Icon name="accountTree" size={16} />
      <span className="truncate">{title}</span>
    </span>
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
      <Menu
        label={`Aktionen für „${title}“`}
        actions={actions}
        triggerSize="compact"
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
      {editable ? (
        body
      ) : (
        <Link to={href} className="page-diagram-embed-body" aria-label={`${title} öffnen`}>
          {body}
        </Link>
      )}
      <span className="page-diagram-embed-foot">
        {caption}
        {more}
      </span>
      {menuAt && (
        <ContextMenu
          label={`Aktionen für „${title}“`}
          actions={actions}
          at={menuAt}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>
  );
}
