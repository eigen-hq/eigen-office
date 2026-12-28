import { cloudPaths } from '@slider/shared';
import { Link, useNavigate } from 'react-router';
import { useRowMenu } from '@/hooks/use-row-menu';
import { apiDownload } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ArrowSquareOutIcon, DownloadSimpleIcon, GraphIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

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
  const menu = useRowMenu();
  const href = host.linkTo('file', id, name);
  const title = titleOf(name);

  const actions: MenuAction[] = [
    { label: t('Öffnen'), icon: <ArrowSquareOutIcon />, onSelect: () => void navigate(href) },
    {
      label: t('Herunterladen'),
      icon: <DownloadSimpleIcon />,
      onSelect: () =>
        void apiDownload(cloudPaths.content(id, null, true), `${title}.diagram`).catch(
          (error: unknown) =>
            host.notify(
              error instanceof Error ? error.message : t('Download fehlgeschlagen'),
              'danger',
            ),
        ),
    },
  ];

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
    <Link
      to={href}
      className="page-diagram-embed-caption"
      aria-label={t('{{title}} öffnen', { title })}
    >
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
          {t('Öffnen')}
        </Link>
      )}
      <ActionMenu
        label={t('Aktionen für „{{title}}“', { title })}
        actions={actions}
        triggerSize="icon-sm"
        triggerClassName="page-diagram-embed-more"
      />
    </span>
  );

  return (
    <div
      className={cn('page-diagram-embed', picked && 'page-picked')}
      onClick={editable ? pick : undefined}
      onDoubleClick={editable ? () => void navigate(href) : undefined}
      {...menu.props}
    >
      <span className="page-diagram-embed-foot">
        {caption}
        {more}
      </span>
      {menu.at && (
        <ActionContextMenu
          label={t('Aktionen für „{{title}}“', { title })}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </div>
  );
}
