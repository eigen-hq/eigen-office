import type { ReactNode } from 'react';
import { SegmentedControl, Select, type Segment } from '@/ui';
import type { MaterialView } from '../../lib/font-families';
import { ViewSearch } from '../ViewSearch';
import { ViewToolbar } from '../ViewToolbar';

/**
 * What the page shows, in the filter's order – the workspace's templates (its slide masters),
 * their colours, the fonts (its own and Slider's), the icons and the pictograms Slider brings
 * along (each its own filter), the words its spell check takes as right („Passt so“).
 */
export type MaterialKind = 'masters' | 'colors' | 'fonts' | 'icons' | 'pictograms' | 'words';
const KINDS: MaterialKind[] = ['masters', 'colors', 'fonts', 'icons', 'pictograms', 'words'];
/** Slider's symbols – the kinds the library's symbol sets have. */
const isSymbols = (kind: MaterialKind) => kind === 'icons' || kind === 'pictograms';
export type MaterialSort = 'name' | 'faces' | 'size';
/** Which fonts „Schriften“ shows: both, Slider's or the workspace's own. */
export type FontSource = 'all' | 'slider' | 'workspace';

const SOURCE_OPTIONS = [
  { value: 'all', label: 'Alle Schriften' },
  { value: 'slider', label: 'Office-Schriften' },
  { value: 'workspace', label: 'Workspace-Schriften' },
] satisfies { value: FontSource; label: string }[];

/** Whose words „Wörter“ shows: the workspace's, or one's own (they go along into every workspace). */
export type WordSource = 'workspace' | 'own';
const WORD_SOURCE_OPTIONS = [
  { value: 'workspace', label: 'Workspace-Wörter' },
  { value: 'own', label: 'Eigene Wörter' },
] satisfies { value: WordSource; label: string }[];

/** The same for „Vorlagen“: Slider's own and the workspace's. */
const MASTER_SOURCE_OPTIONS = [
  { value: 'all', label: 'Alle Vorlagen' },
  { value: 'slider', label: 'Slider-Vorlagen' },
  { value: 'workspace', label: 'Workspace-Vorlagen' },
] satisfies { value: FontSource; label: string }[];

/** Per design, not per file: no size to sort by. */
const byDesign = (kind: MaterialKind) => kind === 'masters' || kind === 'colors';

/** `faces`: a font's faces, a design's layouts or colours. Symbols: no sort, best first; words A–Z. */
const sortOptions = (kind: MaterialKind) =>
  (
    [
      { value: 'name', label: 'Name' },
      {
        value: 'faces',
        label: kind === 'masters' ? 'Layouts' : kind === 'colors' ? 'Farben' : 'Schnitte',
      },
      { value: 'size', label: 'Größe' },
    ] satisfies { value: MaterialSort; label: string }[]
  ).filter((option) => !byDesign(kind) || option.value !== 'size');

/**
 * What the search's button adds to the names: a template's layouts, a font's stand-ins and origin.
 * Symbols: no button – their names and keywords always, as the editor's symbol search. Words: themselves.
 */
const CONTENT_SEARCH = {
  masters: {
    contentLabel: 'Auch Layouts durchsuchen',
    contentPlaceholder: 'Namen, Layouts…',
  },
  colors: {
    contentLabel: 'Auch Farbnamen und Werte durchsuchen',
    contentPlaceholder: 'Vorlagen, Farbnamen, Werte…',
  },
  icons: {
    contentPlaceholder: 'Namen, Stichwörter, z. B. Idee…',
  },
  pictograms: {
    contentPlaceholder: 'Namen, Stichwörter, z. B. Idee…',
  },
  words: {
    contentPlaceholder: 'Wörter…',
  },
  fonts: {
    contentLabel: 'Auch ersetzte Schriften und Herkunft durchsuchen',
    contentPlaceholder: 'Namen, ersetzte Schriften…',
  },
};

interface MaterialToolbarProps {
  kind: MaterialKind;
  onKindChange: (kind: MaterialKind) => void;
  /** Symbols: unknown until the sets are loaded (opened once); `words` until they are there. */
  counts: Record<Exclude<MaterialKind, 'icons' | 'pictograms' | 'words'>, number> & {
    icons?: number;
    pictograms?: number;
    words?: number;
  };
  query: string;
  onQueryChange: (query: string) => void;
  /** Layouts, stand-ins and origins are searched too, not only the names. */
  content: boolean;
  onContentChange: (content: boolean) => void;
  sort: MaterialSort;
  onSortChange: (sort: MaterialSort) => void;
  view: MaterialView;
  onViewChange: (view: MaterialView) => void;
  /** „Schriften“ and „Vorlagen“: whose, picked left of the sort select. */
  source: FontSource;
  onSourceChange: (source: FontSource) => void;
  /** „Vorlagen“ has whose to pick – not in Writer, whose templates are its own. */
  masterSources?: boolean;
  /** „Wörter“ only, the same way. */
  wordSource: WordSource;
  onWordSourceChange: (source: WordSource) => void;
  /** Right next to the filter – the "Neues Asset" button, only its icon when asked. */
  action?: ((iconOnly: boolean) => ReactNode) | undefined;
}

/** The reviews' toolbar for the workspace's material: filter and action left, search, sort, view right. */
export function MaterialToolbar({
  kind,
  onKindChange,
  counts,
  query,
  onQueryChange,
  content,
  onContentChange,
  sort,
  onSortChange,
  view,
  onViewChange,
  source,
  onSourceChange,
  masterSources = true,
  wordSource,
  onWordSourceChange,
  action,
}: MaterialToolbarProps) {
  /**
   * `measure`: the counts that come only later (symbols, words) at least four digits wide –
   * `ViewToolbar`'s copy, the same before and after they come.
   */
  const segmentsOf = (measure = false): Segment<MaterialKind>[] => {
    const counted = (count: number | undefined) => (measure ? Math.max(count ?? 0, 8888) : count);
    return [
      { value: 'masters', label: 'Vorlagen', icon: 'slideMaster', count: counts.masters },
      { value: 'colors', label: 'Farben', icon: 'palette', count: counts.colors },
      { value: 'fonts', label: 'Schriften', icon: 'textFields', count: counts.fonts },
      { value: 'icons', label: 'Icons', icon: 'shapes', count: counted(counts.icons) },
      {
        value: 'pictograms',
        label: 'Piktogramme',
        icon: 'image',
        count: counted(counts.pictograms),
      },
      { value: 'words', label: 'Wörter', icon: 'spellcheck', count: counted(counts.words) },
    ];
  };

  // Whose and the sort, for a kind: the toolbar is measured by the widest of them (`sortVariants`).
  const sortOf = (shown: MaterialKind) => (
    <div className="flex items-center gap-2">
      {shown === 'fonts' && (
        <Select
          aria-label="Schriften von"
          size="toolbar"
          value={source}
          onChange={onSourceChange}
          options={SOURCE_OPTIONS}
        />
      )}
      {shown === 'masters' && masterSources && (
        <Select
          aria-label="Vorlagen von"
          size="toolbar"
          value={source}
          onChange={onSourceChange}
          options={MASTER_SOURCE_OPTIONS}
        />
      )}
      {shown === 'words' && (
        <Select
          aria-label="Wörter von"
          size="toolbar"
          value={wordSource}
          onChange={onWordSourceChange}
          options={WORD_SOURCE_OPTIONS}
        />
      )}
      {shown === 'words' || isSymbols(shown) ? null : (
        <Select
          aria-label="Sortieren nach"
          size="toolbar"
          value={byDesign(shown) && sort === 'size' ? 'name' : sort}
          onChange={onSortChange}
          options={sortOptions(shown)}
        />
      )}
    </div>
  );

  return (
    <ViewToolbar
      filter={(iconOnly, measure) => (
        <SegmentedControl
          label="Bibliothek filtern"
          segments={segmentsOf(measure)}
          value={kind}
          onChange={onKindChange}
          iconOnly={iconOnly}
        />
      )}
      action={action}
      search={
        <ViewSearch
          label="Bibliothek durchsuchen"
          value={query}
          onChange={onQueryChange}
          {...(isSymbols(kind) || kind === 'words'
            ? { ...CONTENT_SEARCH[kind], content: true }
            : { ...CONTENT_SEARCH[kind], content, onContentChange })}
        />
      }
      sort={sortOf(kind)}
      sortVariants={KINDS.map(sortOf)}
      view={view}
      onViewChange={onViewChange}
    />
  );
}
