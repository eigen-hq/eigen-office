import { useMemo, useState, type ReactNode } from 'react';
import { searchFold, type WorkspaceEmoji } from '@slider/shared';
import { DeleteEmoji } from '@/features/workspaces';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useWorkspaceEmoji } from '@/lib/api';
import { withCount } from '@/lib/format';
import { FileBrowserSkeleton } from '../FileBrowser';
import { Empty, LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon, SmileyIcon, TrashIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';
import { t } from '@/lib/i18n';

/** „Emojis“: the workspace's own – picked as files, a double click copies the name one types. */
export function LibraryEmoji({
  query,
  adding,
  action,
}: {
  query: string;
  /** Its form is open above: no „Noch keine“ under it. */
  adding: boolean;
  action: ReactNode;
}) {
  const ui = useCloud();
  const list = useWorkspaceEmoji(ui.workspace.id);
  const { copy } = useCopyToClipboard();
  const [deleting, setDeleting] = useState<readonly WorkspaceEmoji[] | null>(null);
  const found = useMemo(() => {
    const needle = searchFold(query.trim());
    return (list.data ?? []).filter((emoji) => searchFold(emoji.name).includes(needle));
  }, [list.data, query]);

  const copyNames = (emojis: readonly WorkspaceEmoji[]) =>
    void copy(emojis.map((emoji) => `:${emoji.name}:`).join(' ')).then((done) => {
      if (!done)
        ui.notify(
          emojis.length === 1
            ? t('Der Name ließ sich nicht kopieren.')
            : t('Die Namen ließen sich nicht kopieren.'),
          'danger',
        );
    });
  /** Of those picked, one's own to delete. */
  const deletable = (picked: readonly WorkspaceEmoji[]) => picked.filter((each) => each.canDelete);

  if (list.isPending) return <FileBrowserSkeleton view="tiles" />;
  if (list.isLoadingError)
    return <LoadFailed message={list.error.message} onRetry={() => void list.refetch()} />;
  if (list.data?.length === 0)
    return adding ? null : (
      <Empty
        icon={SmileyIcon}
        title={t('Noch keine Emojis')}
        message={t('Hier stehen die eigenen Emojis des Workspace, für Nachrichten und Reaktionen.')}
        action={action}
      />
    );
  if (found.length === 0) return <NoHits label={t('Emojis')} />;
  return (
    <>
      <LibraryTiles
        label={t('Emojis')}
        items={found}
        query={query}
        idOf={(emoji) => emoji.name}
        several={(picked) => {
          const mine = deletable(picked);
          return [
            {
              label: t('Namen kopieren'),
              icon: <CopyIcon />,
              onSelect: () => copyNames(picked),
            },
            ...(mine.length > 0
              ? [
                  {
                    label: withCount(t('Löschen'), mine.length, picked.length),
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    divider: true,
                    onSelect: () => setDeleting(mine),
                  },
                ]
              : []),
          ];
        }}
        // ⌫ only where all of them are one's own to delete.
        remove={(picked) =>
          deletable(picked).length === picked.length ? () => setDeleting(picked) : undefined
        }
        tile={(emoji) => ({
          id: emoji.name,
          name: `:${emoji.name}:`,
          picture: (
            <img src={emoji.url} alt="" draggable={false} className="size-16 object-contain" />
          ),
          actions: [
            {
              label: t('Namen kopieren'),
              icon: <CopyIcon />,
              onSelect: () => copyNames([emoji]),
            },
            ...(emoji.canDelete
              ? [
                  {
                    label: t('Löschen'),
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    divider: true,
                    onSelect: () => setDeleting([emoji]),
                  },
                ]
              : []),
          ],
        })}
      />
      {deleting && (
        <DeleteEmoji
          workspaceId={ui.workspace.id}
          emojis={deleting}
          onClose={() => setDeleting(null)}
          onNotify={ui.notify}
        />
      )}
    </>
  );
}
