import { useMemo, useState } from 'react';
import {
  BRAND_COLORS,
  BRAND_COLOR_VALUES,
  MAX_COLOR_NAME,
  searchFold,
  type WorkspaceColor,
} from '@slider/shared';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import { withCount } from '@/lib/format';
import { useDeleteWorkspaceColor, usePutWorkspaceColor, useWorkspaceColors } from '@/lib/api';
import { ColorMixer } from '@/components/color-mixer';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TextField } from '@/components/ui/text-field';
import { FileBrowserSkeleton } from '../FileBrowser';
import { LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';
import { t } from '@/lib/i18n';

/** The brand's own colours: always there, nobody's to change. */
const BRAND: readonly WorkspaceColor[] = BRAND_COLORS.map((color) => ({
  color: BRAND_COLOR_VALUES[color],
  name: ACCENT_COLOR_NAMES[color],
  canEdit: false,
}));

/** The brand's colours, then those added in the workspace – one of the same value takes its place. */
const withBrand = (added: readonly WorkspaceColor[]) => [
  ...BRAND.filter(({ color }) => !added.some((each) => each.color === color)),
  ...added,
];

/** „Farben“: the brand's colours and the workspace's – picked as files, a double click copies the value. */
export function LibraryColors({ query }: { query: string }) {
  const ui = useCloud();
  const list = useWorkspaceColors(ui.workspace.id);
  const put = usePutWorkspaceColor(ui.workspace.id);
  const remove = useDeleteWorkspaceColor(ui.workspace.id);
  const { copy } = useCopyToClipboard();
  const [deleting, setDeleting] = useState<readonly WorkspaceColor[] | null>(null);
  /** The colour whose name is being typed anew. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const found = useMemo(() => {
    const needle = searchFold(query.trim());
    return withBrand(list.data ?? []).filter(({ name, color }) =>
      searchFold(`${name} ${color}`).includes(needle),
    );
  }, [list.data, query]);

  const copyValues = (colors: readonly WorkspaceColor[]) =>
    void copy(colors.map((each) => each.color.toUpperCase()).join('\n')).then((done) => {
      if (!done)
        ui.notify(
          colors.length === 1
            ? t('Der Farbwert ließ sich nicht kopieren.')
            : t('Die Farbwerte ließen sich nicht kopieren.'),
          'danger',
        );
    });
  /** Of those picked, one's own to delete. */
  const deletable = (picked: readonly WorkspaceColor[]) => picked.filter((each) => each.canEdit);

  if (list.isPending) return <FileBrowserSkeleton view="tiles" />;
  if (list.isLoadingError)
    return <LoadFailed message={list.error.message} onRetry={() => void list.refetch()} />;
  if (found.length === 0) return <NoHits label={t('Farben')} />;
  return (
    <>
      <LibraryTiles
        label={t('Farben')}
        items={found}
        query={query}
        idOf={(each) => each.color}
        several={(picked) => {
          const mine = deletable(picked);
          return [
            {
              label: t('Farbwerte kopieren'),
              icon: <CopyIcon />,
              onSelect: () => copyValues(picked),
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
        tile={(each) => ({
          id: each.color,
          name: each.name,
          picture: <span className="size-full" style={{ backgroundColor: each.color }} />,
          ...(renaming === each.color && {
            naming: {
              label: t('Name der Farbe'),
              maxLength: MAX_COLOR_NAME,
              onDone: (name: string | null) => {
                setRenaming(null);
                if (name)
                  put.mutate(
                    { color: each.color, name },
                    { onError: (error) => ui.notify(error.message, 'danger') },
                  );
              },
            },
          }),
          actions: [
            {
              label: t('Farbwert kopieren'),
              icon: <CopyIcon />,
              onSelect: () => copyValues([each]),
            },
            ...(each.canEdit
              ? [
                  {
                    label: t('Umbenennen'),
                    icon: <PencilSimpleIcon />,
                    onSelect: () => setRenaming(each.color),
                  },
                  {
                    label: t('Löschen'),
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    divider: true,
                    onSelect: () => setDeleting([each]),
                  },
                ]
              : []),
          ],
        })}
      />
      {deleting && (
        <ConfirmDialog
          title={
            deleting.length === 1
              ? t('Farbe „{{name}}“ löschen?', { name: deleting[0]?.name })
              : t('{{deleting}} Farben löschen?', { deleting: deleting.length })
          }
          description={t('Sie {{value}} für alle im Workspace aus der Bibliothek.', {
            value: deleting.length === 1 ? t('verschwindet') : t('verschwinden'),
          })}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            // Each one refused says so (`mutate`'s own callbacks come for the last alone).
            for (const { color } of deleting)
              void remove
                .mutateAsync(color)
                .catch((error: Error) => ui.notify(error.message, 'danger'));
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

/** Where a new colour starts. */
const START = '#3b82f7';

/** A new colour, mixed and named. */
export function ColorForm({ onClose }: { onClose: () => void }) {
  const ui = useCloud();
  const list = useWorkspaceColors(ui.workspace.id);
  const put = usePutWorkspaceColor(ui.workspace.id);
  const [value, setValue] = useState(START);
  const [typed, setTyped] = useState('');
  const name = typed.trim();

  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name) return;
        const same = withBrand(list.data ?? []).find((each) => each.color === value);
        if (same) {
          ui.notify(t('Diese Farbe gibt es schon: „{{name}}“.', { name: same.name }), 'danger');
          return;
        }
        put.mutate(
          { color: value, name },
          { onError: (error) => ui.notify(error.message, 'danger') },
        );
        onClose();
      }}
    >
      <div className="w-64 max-w-full">
        <ColorMixer value={value} onChange={setValue} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          aria-hidden
          className="size-8 rounded-md ring-1 ring-border"
          style={{ backgroundColor: value }}
        />
        <TextField aria-label={t('Name der Farbe')} value={typed} onChange={setTyped} autoFocus>
          <Input maxLength={MAX_COLOR_NAME} placeholder={t('Name')} />
        </TextField>
        <Button type="submit" isDisabled={!name}>
          {t('Hinzufügen')}
        </Button>
        <Button variant="ghost" onPress={onClose}>
          {t('Abbrechen')}
        </Button>
      </div>
    </form>
  );
}
