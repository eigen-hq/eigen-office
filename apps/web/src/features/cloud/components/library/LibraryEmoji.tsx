import { useMemo, useState, type ReactNode } from 'react';
import { emojiNameOf, MAX_EMOJI_NAME, searchFold, type WorkspaceEmoji } from '@slider/shared';
import { DeleteEmoji } from '@/features/workspaces';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useRenameWorkspaceEmoji, useWorkspaceEmoji } from '@/lib/api';
import { withCount } from '@/lib/format';
import { FileBrowserSkeleton } from '../FileBrowser';
import { Empty, LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon, PencilSimpleIcon, SmileyIcon, TrashIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';
import { t } from '@/lib/i18n';

/** Its own for as long as it is there, whatever its name: the picture's address, without its time limit. */
const idOf = (emoji: WorkspaceEmoji) => emoji.url.split('?')[0]!;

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
  const rename = useRenameWorkspaceEmoji(ui.workspace.id);
  /** The one whose name is being typed anew. */
  const [renaming, setRenaming] = useState<string | null>(null);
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
        idOf={idOf}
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
          id: idOf(emoji),
          name: `:${emoji.name}:`,
          picture: (
            <img src={emoji.url} alt="" draggable={false} className="size-16 object-contain" />
          ),
          ...(renaming === idOf(emoji) && {
            naming: {
              label: t('Name des Emoji'),
              // Between its colons, which stay where they are.
              mark: [1, emoji.name.length + 1],
              maxLength: MAX_EMOJI_NAME + 2,
              onDone: (typed: string | null) => {
                setRenaming(null);
                // Capitals and spaces are put right, not refused.
                const next = emojiNameOf((typed ?? '').replace(/^:|:$/g, ''));
                if (next && next !== emoji.name)
                  rename.mutate(
                    { name: emoji.name, next },
                    { onError: (error) => ui.notify(error.message, 'danger') },
                  );
              },
            },
          }),
          actions: [
            {
              label: t('Namen kopieren'),
              icon: <CopyIcon />,
              onSelect: () => copyNames([emoji]),
            },
            ...(emoji.canDelete
              ? [
                  {
                    label: t('Umbenennen'),
                    icon: <PencilSimpleIcon />,
                    onSelect: () => setRenaming(idOf(emoji)),
                  },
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
