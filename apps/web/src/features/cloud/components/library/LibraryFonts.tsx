import { useMemo } from 'react';
import {
  cloudAccessAtLeast,
  cloudBaseName,
  cloudPaths,
  installedFontPath,
  searchFold,
  type CloudNode,
  type InstalledFont,
} from '@slider/shared';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useCloudList, useInstalledFonts } from '@/lib/api';
import { FileBrowserSkeleton } from '../FileBrowser';
import { LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { CopyIcon } from '@phosphor-icons/react';
import { FontPoster } from './FontPoster';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';
import { t } from '@/lib/i18n';

type Font =
  | { id: string; name: string; node: CloudNode }
  | { id: string; name: string; installed: InstalledFont };

/** „JetBrainsMono-Bold.ttf“ as „JetBrainsMono-“, „Bold“ – „OpenSans.ttf“, one word, at its capitals. */
function partsOfFile(name: string): string[] {
  const base = cloudBaseName(name);
  const words = base.split(/(?<=[\s_-])/);
  return words.length > 1 ? words : base.split(/(?<=[a-z])(?=[A-Z])/);
}

/**
 * „Fonts“: the font files a person reaches, whatever folder they lie in – the files themselves,
 * with a file's menu –, then what is installed on the server. Each is its name in itself, over the whole
 * tile (the user, 2026-12-31).
 */
export function LibraryFonts({ query }: { query: string }) {
  const ui = useCloud();
  const files = useCloudList(ui.workspace.id, { scope: 'fonts' });
  const installed = useInstalledFonts();
  const { copy } = useCopyToClipboard();
  const found = useMemo(() => {
    const needle = searchFold(query.trim());
    const all: Font[] = [
      ...(files.data?.nodes ?? []).map((node) => ({ id: node.id, name: node.name, node })),
      ...(installed.data ?? []).map((font) => ({
        id: `installed:${font.file}`,
        name: font.family,
        installed: font,
      })),
    ];
    return all.filter(({ name }) => searchFold(name).includes(needle));
  }, [files.data, installed.data, query]);

  const copyNames = (fonts: readonly Font[]) =>
    void copy(fonts.map(({ name }) => name).join('\n')).then((done) => {
      if (!done) ui.notify(t('Der Name ließ sich nicht kopieren.'), 'danger');
    });
  /** The files among those picked; `null` when something installed is picked with them. */
  const nodesOf = (fonts: readonly Font[]) => {
    const nodes = fonts.flatMap((font) => ('node' in font ? [font.node] : []));
    return nodes.length === fonts.length ? nodes : null;
  };

  if (files.isPending || installed.isPending) return <FileBrowserSkeleton view="tiles" />;
  const failed = files.isLoadingError ? files : installed.isLoadingError ? installed : null;
  if (failed)
    return <LoadFailed message={failed.error.message} onRetry={() => void failed.refetch()} />;
  if (found.length === 0) return <NoHits label={t('Fonts')} />;
  return (
    <LibraryTiles
      label={t('Fonts')}
      items={found}
      query={query}
      idOf={(font) => font.id}
      several={(picked) => {
        const nodes = nodesOf(picked);
        return nodes
          ? ui.actionsFor(nodes)
          : [{ label: t('Namen kopieren'), icon: <CopyIcon />, onSelect: () => copyNames(picked) }];
      }}
      remove={(picked) => {
        const nodes = nodesOf(picked);
        return nodes?.every((node) => cloudAccessAtLeast(node.access, 'edit'))
          ? () => ui.trash(nodes)
          : undefined;
      }}
      tile={(font) =>
        'node' in font
          ? {
              id: font.id,
              name: font.name,
              picture: (typed) => (
                <FontPoster
                  path={cloudPaths.content(font.node.id, font.node.versionId)}
                  name={font.name}
                  parts={partsOfFile(font.name)}
                  typed={typed}
                />
              ),
              actions: ui.actionsFor([font.node]),
              ...(ui.renaming?.where === 'list' &&
                ui.renaming.id === font.id && {
                  naming: {
                    label: t('Dateiname'),
                    mark: [0, cloudBaseName(font.name).length] as [number, number],
                    maxLength: 255,
                    onDone: (name: string | null) => ui.endRename(font.node, name ?? undefined),
                  },
                }),
            }
          : {
              id: font.id,
              name: font.name,
              picture: (typed) => (
                <FontPoster
                  path={installedFontPath(font.installed.file)}
                  name={font.name}
                  parts={font.name.split(/(?<=\s)/)}
                  typed={typed}
                />
              ),
              actions: [
                {
                  label: t('Name kopieren'),
                  icon: <CopyIcon />,
                  onSelect: () => copyNames([font]),
                },
              ],
            }
      }
    />
  );
}
