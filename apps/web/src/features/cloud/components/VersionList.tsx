import { useState } from 'react';
import {
  cloudAccessAtLeast,
  CLOUD_VERSION_DAYS,
  type CloudNode,
  type CloudVersion,
} from '@slider/shared';
import { useDeleteCloudVersion, useLabelCloudVersion, useRestoreCloudVersion } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime } from '@/lib/format';
import {
  PAGE_ROW_INSET,
  pageRowClass,
  pageRowsClass,
  rowDotsClass,
  rowMarkClass,
} from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { NameDialog } from './NameDialog';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import { Badge } from '@/components/ui/badge';
import {
  ClockCounterClockwiseIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { ShowToast } from '@/lib/toast';
import { t } from '@/lib/i18n';

/**
 * A file's versions („Versionen“ in its details), newest first: who saved each and when – a click
 * downloads it; named, restored, deleted from its menu.
 */
export function VersionList({
  node,
  versions,
  notify,
  onDownload,
}: {
  node: Pick<CloudNode, 'id' | 'workspaceId' | 'access'>;
  versions: readonly CloudVersion[];
  notify: ShowToast;
  onDownload: (version: CloudVersion) => void;
}) {
  const restore = useRestoreCloudVersion(node.workspaceId);
  const label = useLabelCloudVersion(node.workspaceId);
  const remove = useDeleteCloudVersion(node.workspaceId);
  const [naming, setNaming] = useState<CloudVersion | null>(null);
  const [removing, setRemoving] = useState<CloudVersion | null>(null);
  const editable = cloudAccessAtLeast(node.access, 'edit');
  const failed = (error: Error) => notify(error.message, 'danger');

  return (
    <div className={pageRowsClass}>
      <GridList aria-label={t('Versionen')} className={cn(pageRowsClass, '@container')}>
        {versions.map((version) => {
          const actions: MenuAction[] = [
            {
              label: t('Herunterladen'),
              icon: <DownloadSimpleIcon />,
              onSelect: () => onDownload(version),
            },
            ...(editable
              ? [
                  {
                    label: version.label ? t('Namen ändern') : t('Version benennen'),
                    icon: <PencilSimpleIcon />,
                    onSelect: () => setNaming(version),
                  } satisfies MenuAction,
                  ...(version.label
                    ? [
                        {
                          label: t('Namen löschen'),
                          icon: <XIcon />,
                          onSelect: () =>
                            label.mutate({ id: version.id, label: null }, { onError: failed }),
                        } satisfies MenuAction,
                      ]
                    : []),
                  ...(version.current
                    ? []
                    : [
                        {
                          label: t('Wiederherstellen'),
                          icon: <ClockCounterClockwiseIcon />,
                          onSelect: () => restore.mutate(version.id, { onError: failed }),
                        } satisfies MenuAction,
                        {
                          label: t('Löschen'),
                          icon: <TrashIcon />,
                          tone: 'danger',
                          onSelect: () => setRemoving(version),
                        } satisfies MenuAction,
                      ]),
                ]
              : []),
          ];
          return (
            <VersionRow
              key={version.id}
              version={version}
              actions={actions}
              onDownload={() => onDownload(version)}
            />
          );
        })}
      </GridList>
      <p className={cn('py-1.5 text-xs text-muted-foreground', PAGE_ROW_INSET)}>
        {t(
          'Jeder Upload über die Datei wird zur neuen Version. Benannte Versionen bleiben für immer, alle anderen {{days}} Tage.',
          { days: CLOUD_VERSION_DAYS },
        )}
      </p>
      {removing && (
        <ConfirmDialog
          onClose={() => setRemoving(null)}
          title={t('Version {{number}} löschen?', { number: removing.number })}
          description={t('Das lässt sich nicht rückgängig machen.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          pending={remove.isPending}
          error={remove.error?.message}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
        />
      )}
      {naming && (
        <NameDialog
          title={t('Version {{number}} benennen', { number: naming.number })}
          label={t('Name der Version')}
          placeholder={t('z. B. An den Vorstand')}
          initialName={naming.label ?? ''}
          submitLabel={t('Benennen')}
          pending={label.isPending}
          error={label.error?.message}
          onClose={() => setNaming(null)}
          onSubmit={(name) =>
            label.mutate({ id: naming.id, label: name }, { onSuccess: () => setNaming(null) })
          }
        />
      )}
    </div>
  );
}

/** One of them, a row as every list's (`pageRowClass`): who, which one, how large, when, its menu. */
function VersionRow({
  version,
  actions,
  onDownload,
}: {
  version: CloudVersion;
  actions: readonly MenuAction[];
  onDownload: () => void;
}) {
  const menu = useRowMenu();
  const number = t('Version {{number}}', { number: version.number });
  const menuLabel = t('Aktionen für {{number}}', { number });
  return (
    <GridListItem
      id={version.id}
      textValue={version.label ?? number}
      onAction={onDownload}
      {...menu.captureProps}
      className={cn(pageRowClass, 'flex cursor-pointer gap-3', ROW_MENU_CLASS)}
    >
      <span className={rowMarkClass}>
        <UserAvatar author={version.createdBy} size="sm" />
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <span
          title={version.label ?? undefined}
          className={cn('text-foreground', version.label ? 'truncate' : 'shrink-0')}
        >
          {version.label ?? number}
        </span>
        {version.current && <Badge variant="secondary">{t('Aktuell')}</Badge>}
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {[
            version.label && number,
            version.restoredFrom !== null &&
              t('aus Version {{restoredFrom}}', { restoredFrom: version.restoredFrom }),
            version.createdBy.name,
          ]
            .filter(Boolean)
            .join(' | ')}
        </span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums @max-md:hidden">
        {formatFileSize(version.sizeBytes)}
      </span>
      <span
        title={formatDateTime(version.createdAt)}
        className="shrink-0 text-xs text-muted-foreground tabular-nums"
      >
        {formatRelativeTime(version.createdAt)}
      </span>
      <span {...itemControlProps} className={cn('flex shrink-0', rowDotsClass)}>
        <ActionMenu label={menuLabel} actions={actions} triggerSize="icon-sm" />
      </span>
      {menu.at && (
        <ActionContextMenu label={menuLabel} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </GridListItem>
  );
}
