import { useEffect, useId, useMemo, useState } from 'react';
import {
  API_PREFIX,
  cloudAccessAtLeast,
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
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';
import { t } from '@/lib/i18n';

type Font =
  | { id: string; name: string; node: CloudNode }
  | { id: string; name: string; installed: InstalledFont };

/**
 * „Fonts“: the font files a person reaches, whatever folder they lie in – the files themselves,
 * with a file's menu –, then what is installed on the server. Each drawn in itself.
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
              picture: <FontSample path={cloudPaths.content(font.node.id, font.node.versionId)} />,
              actions: ui.actionsFor([font.node]),
              ...(ui.renaming?.where === 'list' &&
                ui.renaming.id === font.id && {
                  naming: {
                    label: t('Dateiname'),
                    maxLength: 255,
                    onDone: (name: string | null) => ui.endRename(font.node, name ?? undefined),
                  },
                }),
            }
          : {
              id: font.id,
              name: font.name,
              picture: <FontSample path={installedFontPath(font.installed.file)} />,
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

/** „Aa“ in the font of the file at `path` (under `API_PREFIX`) – nothing until it is there. */
function FontSample({ path }: { path: string }) {
  const family = `sample-${useId()}`;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let gone = false;
    const face = new FontFace(family, `url("${API_PREFIX}${path}")`);
    document.fonts.add(face);
    face.load().then(
      () => !gone && setShown(true),
      // Not a font the browser reads: in the page's own.
      () => !gone && setShown(true),
    );
    return () => {
      gone = true;
      // Its page's picture still slides out with it (`TabSlide`), two of the longest movements at most.
      window.setTimeout(() => document.fonts.delete(face), 2000);
    };
  }, [family, path]);
  return (
    <span
      aria-hidden
      className="text-5xl text-foreground"
      style={{ fontFamily: `"${family}", sans-serif`, opacity: shown ? 1 : 0 }}
    >
      Aa
    </span>
  );
}
