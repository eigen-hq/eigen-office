import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { iconPng, iconSvg, loadIcons, searchIcons, type IconKind } from '@/features/icons';
import { FileBrowserSkeleton } from '../FileBrowser';
import { LoadFailed } from '../Empty';
import { useCloud } from '../../hooks/useCloud';
import { cn } from '@/lib/utils';
import { CopyIcon, FileSvgIcon } from '@phosphor-icons/react';
import { LibraryTiles } from './LibraryTiles';
import { NoHits } from './NoHits';

/** „Icons“ and „Piktogramme“: the sets the app brings along – picked as files, a double click copies one
 * as a picture. */
export function LibraryIcons({
  kind,
  label,
  query,
}: {
  kind: IconKind;
  label: string;
  query: string;
}) {
  const ui = useCloud();
  const set = useQuery({
    queryKey: ['icon-set', kind],
    queryFn: () => loadIcons(kind),
    // It never changes while the page is open.
    staleTime: Infinity,
  });
  const found = useMemo(() => searchIcons(set.data ?? [], query), [set.data, query]);

  const copy = (type: string, content: Promise<Blob> | string) =>
    // The content as a promise: Safari takes a copy only right in the click.
    void Promise.resolve()
      .then(() =>
        typeof content === 'string'
          ? navigator.clipboard.writeText(content)
          : navigator.clipboard.write([new ClipboardItem({ [type]: content })]),
      )
      .catch(() => ui.notify('Das Symbol ließ sich nicht kopieren.', 'danger'));

  if (set.isPending) return <FileBrowserSkeleton view="tiles" />;
  if (set.isError)
    return <LoadFailed message={set.error.message} onRetry={() => void set.refetch()} />;
  if (found.length === 0) return <NoHits label={label} />;
  return (
    <LibraryTiles
      label={label}
      items={found}
      query={query}
      idOf={(icon) => icon.id}
      several={(picked) => [
        {
          label: 'Als SVG kopieren',
          icon: <FileSvgIcon />,
          onSelect: () =>
            copy('text/plain', picked.map((icon) => iconSvg(icon, 'currentColor')).join('\n')),
        },
      ]}
      tile={(icon) => ({
        id: icon.id,
        name: icon.label,
        picture: (
          // The sets' bodies are only paths and circles of our own files.
          <svg
            aria-hidden
            viewBox={icon.viewBox}
            fill="currentColor"
            color="currentColor"
            className={cn('text-foreground', kind === 'pictograms' ? 'size-16' : 'size-12')}
            dangerouslySetInnerHTML={{ __html: icon.body }}
          />
        ),
        actions: [
          {
            label: 'Als Bild kopieren',
            icon: <CopyIcon />,
            onSelect: () => copy('image/png', iconPng(icon)),
          },
          {
            label: 'Als SVG kopieren',
            icon: <FileSvgIcon />,
            onSelect: () => copy('text/plain', iconSvg(icon, 'currentColor')),
          },
        ],
      })}
    />
  );
}
