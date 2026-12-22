import { useMemo, useState, type ReactNode } from 'react';
import { searchFold, type WorkspaceEmoji } from '@slider/shared';
import { DeleteEmoji } from '@/features/workspaces';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useWorkspaceEmoji } from '@/lib/api';
import { FileBrowserSkeleton } from '../FileBrowser';
import { Empty, LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon, SmileyIcon, TrashIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';

/** „Emojis“: the workspace's own, as in its settings – a click copies the name one types. */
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
  const [deleting, setDeleting] = useState<WorkspaceEmoji | null>(null);
  const found = useMemo(() => {
    const needle = searchFold(query.trim());
    return (list.data ?? []).filter((emoji) => searchFold(emoji.name).includes(needle));
  }, [list.data, query]);

  if (list.isPending) return <FileBrowserSkeleton view="tiles" />;
  if (list.isLoadingError)
    return <LoadFailed message={list.error.message} onRetry={() => void list.refetch()} />;
  if (list.data?.length === 0)
    return adding ? null : (
      <Empty
        icon={SmileyIcon}
        title="Noch keine Emojis"
        message="Hier stehen die eigenen Emojis des Workspace, für Nachrichten und Reaktionen."
        action={action}
      />
    );
  if (found.length === 0) return <NoHits label="Emojis" />;
  return (
    <>
      <LibraryTiles
        label="Emojis"
        items={found}
        tile={(emoji) => ({
          id: emoji.name,
          name: `:${emoji.name}:`,
          meta: emoji.by ?? undefined,
          picture: (
            <img src={emoji.url} alt="" draggable={false} className="size-16 object-contain" />
          ),
          actions: [
            {
              label: 'Namen kopieren',
              icon: <CopyIcon />,
              onSelect: () =>
                void copy(`:${emoji.name}:`).then((done) =>
                  done
                    ? ui.notify(`„:${emoji.name}:“ kopiert`)
                    : ui.notify('Der Name ließ sich nicht kopieren.', 'danger'),
                ),
            },
            ...(emoji.canDelete
              ? [
                  {
                    label: 'Löschen',
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    divider: true,
                    onSelect: () => setDeleting(emoji),
                  },
                ]
              : []),
          ],
        })}
      />
      {deleting && (
        <DeleteEmoji
          workspaceId={ui.workspace.id}
          emoji={deleting}
          onClose={() => setDeleting(null)}
          onNotify={ui.notify}
        />
      )}
    </>
  );
}
