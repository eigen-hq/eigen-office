import { startTransition, useEffect, useState, type ReactNode } from 'react';
import { cloudExtensionsOf, CLOUD_SLIDE_TEMPLATES, searchFold } from '@slider/shared';
import { atLeast, EMOJI_PICTURES, NewEmoji, ViewSearch } from '@/features/workspaces';
import { useColumnSearch } from '@/hooks/use-column-search';
import { useSearchParam } from '@/hooks/use-search-param';
import { useCloudList, useInstalledFonts, useWorkspaceColors, useWorkspaceEmoji } from '@/lib/api';
import { PAGE_COVERS } from '@/lib/page-covers';
import { CLOUD_LIST_PARAM } from '@/lib/routes';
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
import { useIconSet } from './components/library/icon-set';
import { ColorForm, LibraryColors } from './components/library/LibraryColors';
import { LibraryFonts } from './components/library/LibraryFonts';
import { LibraryEmoji } from './components/library/LibraryEmoji';
import { LibraryIcons } from './components/library/LibraryIcons';
import { NoHits } from './components/library/NoHits';
import { ListToolbar } from './components/ListToolbar';
import { useCloud } from './hooks/useCloud';
import { useCloudView } from './hooks/useCloudView';
import { useStoredSort } from './hooks/useStoredChoice';
import { CLOUD_SORTS, CLOUD_VIEW_KEY, CLOUD_VIEWS, sortNodes } from './lib/kinds';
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
import { t } from '@/lib/i18n';

const TABS = [
  {
    value: 'fonts',
    label: t('Fonts'),
    icon: TextTIcon,
    accept: cloudExtensionsOf('font'),
  },
  {
    value: 'folien',
    label: t('Folien'),
    icon: PresentationIcon,
    accept: CLOUD_SLIDE_TEMPLATES,
    scope: 'slideTemplates',
  },
  { value: 'farben', label: t('Farben'), icon: PaletteIcon },
  { value: 'piktogramme', label: t('Piktogramme'), icon: ShapesIcon },
  { value: 'icons', label: t('Icons'), icon: StarIcon },
  { value: 'emojis', label: t('Emojis'), icon: SmileyIcon },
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
  const [asked, ask] = useSearchParam(CLOUD_LIST_PARAM);
  const tab = TABS.find((each) => each.value === asked) ?? TABS[0];
  const files = 'scope' in tab ? tab : null;
  const listing = useCloudList(ui.workspace.id, { scope: 'slideTemplates' }, !!files);
  // What each tab stands on: fetched as it is opened, the last one stays until it is there (`TabSlide`).
  const fontFiles = useCloudList(ui.workspace.id, { scope: 'fonts' }, tab.value === 'fonts');
  const installed = useInstalledFonts();
  const colors = useWorkspaceColors(ui.workspace.id);
  const emojis = useWorkspaceEmoji(ui.workspace.id);
  const icons = useIconSet(
    tab.value === 'icons' ? 'icons' : tab.value === 'piktogramme' ? 'pictograms' : null,
  );
  const waits = {
    fonts: fontFiles.isPending || installed.isPending,
    folien: listing.isPending,
    farben: colors.isPending,
    piktogramme: icons.isPending,
    icons: icons.isPending,
    emojis: emojis.isPending,
  }[tab.value];
  const [query, setQuery] = useState('');
  const needle = searchFold(query.trim());
  const { sort, turn, sortBy, pickSort } = useStoredSort(
    'slider.library.sort',
    CLOUD_SORTS,
    'name',
  );
  const [view, setView] = useCloudView(CLOUD_VIEW_KEY);
  const tiles = view === 'tiles';
  const columnSearch = useColumnSearch(NO_FILE_COLUMNS, tab.value);
  const accept = 'accept' in tab ? tab.accept : null;
  const target = accept && ui.home?.ownFiles !== false ? ui.ownFiles : null;
  // What is being added: its form stands in the page, over the tiles.
  const [mixing, setMixing] = useState(false);
  const [emoji, setEmoji] = useState<{ picture: File; preview: string } | null>(null);
  // Let go of once its form is gone: the page sliding out still shows it.
  useEffect(() => () => void (emoji && URL.revokeObjectURL(emoji.preview)), [emoji]);
  const mayAdd = atLeast(ui.workspace.role, 'member');

  const all = (files && listing.data?.nodes) || [];
  const named = needle ? all.filter((node) => searchFold(node.name).includes(needle)) : all;
  const sorted = sortNodes(named, sort, turn);
  const visible = tiles
    ? sorted
    : columnSearch.within(sorted, (node, name) => fileColumnText(node, name, ui.userId));

  /** A file picker as one thing in the phone's dock, which counts its buttons: it brings its hidden input along. */
  const whole = (picker: ReactNode) => <div className="flex min-w-0 shrink-0">{picker}</div>;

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
        target &&
        whole(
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
            {button(t('Hochladen'), UploadSimpleIcon, () => {})}
          </FileTrigger>,
        )
      );
    if (!mayAdd) return null;
    if (tab.value === 'farben')
      return button(t('Farbe hinzufügen'), PlusIcon, () => {
        // A search left standing would hide what is added.
        setQuery('');
        setMixing(true);
      });
    if (tab.value === 'emojis')
      return whole(
        <FileTrigger
          accept={EMOJI_PICTURES}
          onFiles={([picture]) => {
            if (!picture) return setEmoji(null);
            setQuery('');
            setEmoji({ picture, preview: URL.createObjectURL(picture) });
          }}
        >
          {button(t('Hochladen'), UploadSimpleIcon, () => {})}
        </FileTrigger>,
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
      title={t('Noch keine Vorlagen')}
      message={t(
        'Hier stehen Vorlagendateien (.potx, .otp) und jede Präsentation, bei der du im Menü „Als Vorlage verwenden“ wählst.',
      )}
      action={action(false, 'lg')}
    />
  ) : null;

  return (
    <CloudPage
      docTitle={t('Bibliothek | {{label}}', { label: tab.label })}
      title={t('Bibliothek')}
      cover={PAGE_COVERS.library}
      searchRow
      crumbs={[{ label: t('Bibliothek') }]}
      nodes={visible}
      tab={{
        of: 'bibliothek',
        // Tiles and rows are its files' own.
        at: [TABS.indexOf(tab), files ? CLOUD_VIEWS.indexOf(view) : 0],
        waits,
      }}
      target={target}
      toolbar={
        <ListToolbar
          lead={
            <SegmentedControl
              label={t('Bibliothek zeigen')}
              segments={TABS}
              value={tab.value}
              // The form goes with its tab's page, not before it: the address changes as a
              // transition (React Router), so this does.
              onChange={(next) =>
                startTransition(() => {
                  setMixing(false);
                  setEmoji(null);
                  ask(next === TABS[0].value ? null : next);
                })
              }
            />
          }
          search={
            <ViewSearch
              label={t('{{label}} durchsuchen', { label: tab.label })}
              value={query}
              onChange={setQuery}
              fill
            />
          }
          // As rows, the header over them sorts instead (`FileBrowser`'s `heads`).
          {...(files && tiles && { sort, onSortChange: pickSort })}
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
              <NewEmoji
                key={emoji.preview}
                workspaceId={ui.workspace.id}
                {...emoji}
                onClose={() => setEmoji(null)}
                onNotify={ui.notify}
              />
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
