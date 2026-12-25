import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { cloudExtensionsOf, CLOUD_SLIDE_TEMPLATES, searchFold } from '@slider/shared';
import { atLeast, EMOJI_PICTURES, NewEmoji, ViewSearch } from '@/features/workspaces';
import { useColumnSearch } from '@/hooks/use-column-search';
import { useCloudList } from '@/lib/api';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CLOUD_LIST_PARAM } from '@/lib/routes';
import { useViewChoice } from '@/lib/view-choice';
import { SegmentedControl } from '@/components/segmented-control';
import { HeadButton } from '@/components/head-button';
import { Button } from '@/components/ui/button';
import { FileTrigger } from '@/components/ui/file-trigger';
import { CloudPage } from './components/CloudPage';
import { Empty, LoadFailed } from './components/Empty';
import {
  FileBrowser,
  FileBrowserSkeleton,
  fileColumnText,
  NO_FILE_COLUMNS,
} from './components/FileBrowser';
import { ColorForm, LibraryColors } from './components/library/LibraryColors';
import { LibraryFonts } from './components/library/LibraryFonts';
import { LibraryEmoji } from './components/library/LibraryEmoji';
import { LibraryIcons } from './components/library/LibraryIcons';
import { NoHits } from './components/library/NoHits';
import { ListToolbar } from './components/ListToolbar';
import { useCloud } from './hooks/useCloud';
import { useStoredChoice } from './hooks/useStoredChoice';
import {
  CLOUD_SORTS,
  CLOUD_VIEW_KEY,
  CLOUD_VIEWS,
  SORT_TURNS,
  sortNodes,
  type CloudSort,
} from './lib/kinds';
import {
  PaletteIcon,
  PlusIcon,
  PresentationIcon,
  ShapesIcon,
  SmileyIcon,
  StarIcon,
  TextTIcon,
  UploadSimpleIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

const TABS = [
  {
    value: 'fonts',
    label: 'Fonts',
    icon: TextTIcon,
    accept: cloudExtensionsOf('font'),
  },
  {
    value: 'folien',
    label: 'Folien',
    icon: PresentationIcon,
    accept: CLOUD_SLIDE_TEMPLATES,
    scope: 'slideTemplates',
  },
  { value: 'farben', label: 'Farben', icon: PaletteIcon },
  { value: 'piktogramme', label: 'Piktogramme', icon: ShapesIcon },
  { value: 'icons', label: 'Icons', icon: StarIcon },
  { value: 'emojis', label: 'Emojis', icon: SmileyIcon },
] as const;

/**
 * „Bibliothek“ (the user, 2026-12-22), laid out as „Dateien“: what is used again and again, not
 * every file. „Folien“: the slide templates alone (the user, 2026-12-25) a person reaches –
 * template files and presentations marked „Als Vorlage verwenden“ –, whatever folder they lie in:
 * the same files, not copies, so what is done to one here is done to it there; what is added goes
 * to one's own files, as on „Dateien“'s „Alle“. „Fonts“: font files the same way, and those
 * installed on the server. „Farben“: the brand's and those added in the workspace, „Emojis“ the
 * workspace's own, „Piktogramme“ and „Icons“ come with the app.
 */
export function Component() {
  const ui = useCloud();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((each) => each.value === params.get(CLOUD_LIST_PARAM)) ?? TABS[0];
  const files = 'scope' in tab ? tab : null;
  const listing = useCloudList(ui.workspace.id, { scope: 'slideTemplates' }, !!files);
  const [query, setQuery] = useState('');
  const needle = searchFold(query.trim());
  const [sort, setSort] = useStoredChoice('slider.library.sort', CLOUD_SORTS, 'name');
  const [turn, setTurn] = useStoredChoice('slider.library.sort-turn', SORT_TURNS, 'as-is');
  // The list's header: a column's button sorts by it, pressed again the other way round.
  const sortBy = (next: CloudSort) => {
    setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
    setSort(next);
  };
  const [view, setView] = useViewChoice(CLOUD_VIEW_KEY, CLOUD_VIEWS, 'list');
  const tiles = view === 'tiles';
  const columnSearch = useColumnSearch(NO_FILE_COLUMNS, tab.value);
  const accept = 'accept' in tab ? tab.accept : null;
  const target = accept && ui.home?.ownFiles !== false ? ui.ownFiles : null;
  // What is being added: its form stands in the page, over the tiles.
  const [mixing, setMixing] = useState(false);
  const [emoji, setEmoji] = useState<{ picture: File; preview: string } | null>(null);
  const closeEmoji = () => {
    if (emoji) URL.revokeObjectURL(emoji.preview);
    setEmoji(null);
  };
  const mayAdd = atLeast(ui.workspace.role, 'member');

  const all = (files && listing.data?.nodes) || [];
  const named = needle ? all.filter((node) => searchFold(node.name).includes(needle)) : all;
  const sorted = sortNodes(named, sort, turn);
  const visible = tiles
    ? sorted
    : columnSearch.within(sorted, (node, name) => fileColumnText(node, name, ui.userId));

  /** The tab's one action: in the toolbar, and where the tab is still empty. */
  // In the head as every page's (`HeadButton`), in an empty list large.
  const action = (tight: boolean, size?: 'lg'): ReactNode => {
    const button = (label: string, icon: PhosphorIcon, onPress: () => void) => {
      const Icon = icon;
      return size ? (
        <Button className="shrink-0" size={size} onPress={onPress}>
          {label}
          <Icon data-icon="inline-end" />
        </Button>
      ) : (
        <HeadButton label={label} icon={icon} tight={tight} onPress={onPress} />
      );
    };
    if (accept)
      return (
        target && (
          <FileTrigger
            accept={accept.map((extension) => `.${extension}`)}
            multiple
            onFiles={(picked) =>
              ui.upload(
                picked.map((file) => ({ file, path: '' })),
                target,
              )
            }
          >
            {button('Hochladen', UploadSimpleIcon, () => {})}
          </FileTrigger>
        )
      );
    if (!mayAdd) return null;
    if (tab.value === 'farben')
      return button('Farbe hinzufügen', PlusIcon, () => {
        // A search left standing would hide what is added.
        setQuery('');
        setMixing(true);
      });
    if (tab.value === 'emojis')
      return (
        <FileTrigger
          accept={EMOJI_PICTURES}
          onFiles={([picture]) => {
            closeEmoji();
            if (!picture) return;
            setQuery('');
            setEmoji({ picture, preview: URL.createObjectURL(picture) });
          }}
        >
          {button('Hochladen', UploadSimpleIcon, () => {})}
        </FileTrigger>
      );
    return null;
  };

  const instead = !files ? null : listing.isPending ? (
    <FileBrowserSkeleton view={view} />
  ) : listing.isLoadingError ? (
    <LoadFailed message={listing.error.message} onRetry={() => void listing.refetch()} />
  ) : all.length === 0 ? (
    <Empty
      icon={files.icon}
      title="Noch keine Vorlagen"
      message="Hier stehen Vorlagendateien (.potx, .otp) und jede Präsentation, bei der du im Menü „Als Vorlage verwenden“ wählst."
      action={action(false, 'lg')}
    />
  ) : null;

  return (
    <CloudPage
      docTitle={`Bibliothek | ${tab.label}`}
      title="Bibliothek"
      cover={PAGE_COVERS.library}
      crumbs={[{ label: 'Bibliothek' }]}
      nodes={visible}
      tab={{
        of: 'bibliothek',
        // Tiles and rows are its files' own.
        at: [TABS.indexOf(tab), files ? CLOUD_VIEWS.indexOf(view) : 0],
        waits: files !== null && listing.isPending,
      }}
      target={target}
      toolbar={
        <ListToolbar
          lead={
            <SegmentedControl
              label="Bibliothek zeigen"
              segments={TABS.map(({ value, label, icon }) => ({ value, label, icon }))}
              value={tab.value}
              onChange={(next) => {
                setMixing(false);
                closeEmoji();
                setParams((now) => {
                  const after = new URLSearchParams(now);
                  if (next === TABS[0].value) after.delete(CLOUD_LIST_PARAM);
                  else after.set(CLOUD_LIST_PARAM, next);
                  return after;
                });
              }}
            />
          }
          search={
            <ViewSearch label={`${tab.label} durchsuchen`} value={query} onChange={setQuery} fill />
          }
          // As rows, the header over them sorts instead (`FileBrowser`'s `heads`).
          {...(files &&
            tiles && {
              sort,
              onSortChange: (next: CloudSort) => {
                setTurn('as-is');
                setSort(next);
              },
            })}
          {...(files && { view, onViewChange: setView })}
          action={action}
        />
      }
    >
      {(selection) =>
        files ? (
          <FileBrowser
            nodes={visible}
            mode="across"
            view={view}
            selection={selection}
            heads={{ sort, turn, onSort: sortBy, search: columnSearch }}
            into={target}
            turn={{
              at: instead ? null : tab.value,
              loading: listing.isPending,
              instead,
              none: <NoHits label={tab.label} />,
            }}
          />
        ) : tab.value === 'fonts' ? (
          <LibraryFonts query={query} />
        ) : tab.value === 'farben' ? (
          <>
            {mixing && <ColorForm onClose={() => setMixing(false)} />}
            <LibraryColors query={query} />
          </>
        ) : tab.value === 'emojis' ? (
          <>
            {emoji && (
              <div>
                <NewEmoji
                  key={emoji.preview}
                  workspaceId={ui.workspace.id}
                  {...emoji}
                  onClose={closeEmoji}
                  onNotify={ui.notify}
                />
              </div>
            )}
            <LibraryEmoji query={query} adding={emoji !== null} action={action(false, 'lg')} />
          </>
        ) : (
          <LibraryIcons
            key={tab.value}
            kind={tab.value === 'icons' ? 'icons' : 'pictograms'}
            label={tab.label}
            query={query}
          />
        )
      }
    </CloudPage>
  );
}
