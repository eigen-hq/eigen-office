import { useMemo, useState, type ReactNode } from 'react';
import { MAX_COLOR_NAME, searchFold, type WorkspaceColor } from '@slider/shared';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useDeleteWorkspaceColor, usePutWorkspaceColor, useWorkspaceColors } from '@/lib/api';
import { ColorMixer } from '@/components/color-mixer';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { FileBrowserSkeleton } from '../FileBrowser';
import { Empty, LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon, PaletteIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';

/** „Farben“: the workspace's brand colours – a click copies the value. */
export function LibraryColors({
  query,
  adding,
  action,
  onRename,
}: {
  query: string;
  /** Its form is open above: no „Noch keine“ under it. */
  adding: boolean;
  action: ReactNode;
  onRename: (color: WorkspaceColor) => void;
}) {
  const ui = useCloud();
  const list = useWorkspaceColors(ui.workspace.id);
  const remove = useDeleteWorkspaceColor(ui.workspace.id);
  const { copy } = useCopyToClipboard();
  const [deleting, setDeleting] = useState<WorkspaceColor | null>(null);
  const found = useMemo(() => {
    const needle = searchFold(query.trim());
    return (list.data ?? []).filter(({ name, color }) =>
      searchFold(`${name} ${color}`).includes(needle),
    );
  }, [list.data, query]);

  if (list.isPending) return <FileBrowserSkeleton view="tiles" />;
  if (list.isLoadingError)
    return <LoadFailed message={list.error.message} onRetry={() => void list.refetch()} />;
  if (list.data?.length === 0)
    return adding ? null : (
      <Empty
        icon={PaletteIcon}
        title="Noch keine Farben"
        message="Hier stehen die Farben eurer Marke, für alle im Workspace."
        action={action}
      />
    );
  if (found.length === 0) return <NoHits label="Farben" />;
  return (
    <>
      <LibraryTiles
        label="Farben"
        items={found}
        tile={(each) => ({
          id: each.color,
          name: each.name,
          meta: each.color.toUpperCase(),
          picture: <span className="size-full" style={{ backgroundColor: each.color }} />,
          actions: [
            {
              label: 'Farbwert kopieren',
              icon: <CopyIcon />,
              onSelect: () =>
                void copy(each.color.toUpperCase()).then((done) =>
                  done
                    ? ui.notify(`${each.color.toUpperCase()} kopiert`)
                    : ui.notify('Der Farbwert ließ sich nicht kopieren.', 'danger'),
                ),
            },
            ...(each.canEdit
              ? [
                  {
                    label: 'Umbenennen',
                    icon: <PencilSimpleIcon />,
                    onSelect: () => onRename(each),
                  },
                  {
                    label: 'Löschen',
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    divider: true,
                    onSelect: () => setDeleting(each),
                  },
                ]
              : []),
          ],
        })}
      />
      {deleting && (
        <ConfirmDialog
          title={`Farbe „${deleting.name}“ löschen?`}
          description="Sie verschwindet für alle im Workspace aus der Bibliothek."
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove.mutate(deleting.color, {
              onError: (error) => ui.notify(error.message, 'danger'),
            });
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

/** Where a new colour starts. */
const START = '#3b82f7';

/** A colour mixed and named – or, with `color`, one there already named anew. */
export function ColorForm({ color, onClose }: { color?: WorkspaceColor; onClose: () => void }) {
  const ui = useCloud();
  const list = useWorkspaceColors(ui.workspace.id);
  const put = usePutWorkspaceColor(ui.workspace.id);
  const [value, setValue] = useState(color?.color ?? START);
  const [typed, setTyped] = useState(color?.name ?? '');
  const name = typed.trim();

  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-4 pt-9"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name) return;
        const same = color ? undefined : list.data?.find((each) => each.color === value);
        if (same) {
          ui.notify(`Diese Farbe gibt es schon: „${same.name}“.`, 'danger');
          return;
        }
        put.mutate(
          { color: value, name },
          { onError: (error) => ui.notify(error.message, 'danger') },
        );
        onClose();
      }}
    >
      {!color && (
        <div className="w-64 max-w-full">
          <ColorMixer value={value} onChange={(next) => setValue(next.toLowerCase())} />
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          aria-hidden
          className="size-8 rounded-md ring-1 ring-border"
          style={{ backgroundColor: value }}
        />
        <TextField aria-label="Name der Farbe" value={typed} onChange={setTyped} autoFocus>
          <Input maxLength={MAX_COLOR_NAME} placeholder="Name" />
        </TextField>
        <Button type="submit" isDisabled={!name}>
          {color ? 'Umbenennen' : 'Hinzufügen'}
        </Button>
        <Button variant="ghost" onPress={onClose}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
