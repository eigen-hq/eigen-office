import { useState } from 'react';
import {
  cloudAccessAtLeast,
  CLOUD_VERSION_DAYS,
  type CloudNode,
  type CloudVersion,
} from '@slider/shared';
import { useDeleteCloudVersion, useLabelCloudVersion, useRestoreCloudVersion } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { NameDialog } from './NameDialog';
import { InlineButton } from '@/components/ui/link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  ClockCounterClockwiseIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  StarIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import type { ShowToast } from '@/lib/toast';

/**
 * A file's versions („Fassungen“): who saved each and when, named ones starred – downloaded,
 * named, restored, deleted from its menu. Shown in Cloud's details.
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
    <div className="flex flex-col gap-1">
      <ol className="flex flex-col gap-1">
        {versions.map((version) => {
          const actions: MenuAction[] = [
            {
              label: 'Herunterladen',
              icon: <DownloadSimpleIcon />,
              onSelect: () => onDownload(version),
            },
            ...(editable
              ? [
                  {
                    label: version.label ? 'Namen ändern' : 'Fassung benennen',
                    icon: <PencilSimpleIcon />,
                    onSelect: () => setNaming(version),
                  } satisfies MenuAction,
                  ...(version.label
                    ? [
                        {
                          label: 'Namen löschen',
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
                          label: 'Wiederherstellen',
                          icon: <ClockCounterClockwiseIcon />,
                          onSelect: () => restore.mutate(version.id, { onError: failed }),
                        } satisfies MenuAction,
                        {
                          label: 'Löschen',
                          icon: <TrashIcon />,
                          tone: 'danger',
                          onSelect: () => setRemoving(version),
                        } satisfies MenuAction,
                      ]),
                ]
              : []),
          ];
          return (
            <li
              key={version.id}
              className={cn(
                'flex items-start gap-3 rounded-lg p-3',
                version.current && 'bg-muted ring-1 ring-border',
              )}
            >
              {version.label ? (
                <Avatar className={SQUARE_AVATAR}>
                  <AvatarFallback>
                    <StarIcon />
                  </AvatarFallback>
                </Avatar>
              ) : (
                <UserAvatar author={version.createdBy} size="default" />
              )}
              <InlineButton
                title="Diese Fassung herunterladen"
                onPress={() => onDownload(version)}
                className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
              >
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="truncate">
                    {version.label
                      ? `„${version.label}“`
                      : `${version.current ? 'Jetzt | ' : ''}Fassung ${version.number}`}
                  </span>
                  {version.label && version.current && <Badge variant="secondary">Jetzt</Badge>}
                </span>
                <span
                  className="truncate text-xs text-muted-foreground"
                  title={formatDateTime(version.createdAt)}
                >
                  {version.label ? `Fassung ${version.number} | ` : ''}
                  {version.createdBy.name} | {formatRelativeTime(version.createdAt)} |{' '}
                  {formatFileSize(version.sizeBytes)}
                </span>
                {version.restoredFrom !== null && (
                  <span className="text-xs text-muted-foreground">
                    Wiederhergestellt aus Fassung {version.restoredFrom}
                  </span>
                )}
              </InlineButton>
              <ActionMenu
                label={`Aktionen für Fassung ${version.number}`}
                actions={actions}
                triggerSize="icon-sm"
              />
            </li>
          );
        })}
      </ol>
      <p className="px-1 pt-3 text-xs text-muted-foreground">
        Jeder Upload über die Datei wird zur Fassung. Benannte Fassungen bleiben für immer, alle
        anderen {CLOUD_VERSION_DAYS} Tage.
      </p>
      {removing && (
        <ConfirmDialog
          onClose={() => setRemoving(null)}
          title={`Fassung ${removing.number} löschen?`}
          description="Das lässt sich nicht rückgängig machen."
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          pending={remove.isPending}
          error={remove.error?.message}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
        />
      )}
      {naming && (
        <NameDialog
          title={`Fassung ${naming.number} benennen`}
          label="Name der Fassung"
          placeholder="z. B. An den Vorstand"
          initialName={naming.label ?? ''}
          submitLabel="Benennen"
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
