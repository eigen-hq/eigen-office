import {
  isWriterMarkdown,
  type CloudAgentSummary,
  type CloudArea,
  type CloudFileType,
  type CloudNode,
} from '@slider/shared';
import {
  FileIcon,
  FileTextIcon,
  FileZipIcon,
  FilmStripIcon,
  GraphIcon,
  ImageIcon,
  MusicNoteIcon,
  PresentationIcon,
  TableIcon,
  TextAaIcon,
  TextTIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** How a kind of file is called and drawn: its name, its symbol, its tint. */
interface Kind {
  label: string;
  icon: PhosphorIcon;
  /** Tile fill and symbol colour (design tokens, so both themes carry them). */
  tile: string;
  ink: string;
}

export const FILE_KINDS: Record<CloudFileType, Kind> = {
  document: {
    label: t('Dokument'),
    icon: FileTextIcon,
    tile: 'bg-accent-blue/15',
    ink: 'text-accent-blue',
  },
  presentation: {
    label: t('Präsentation'),
    icon: PresentationIcon,
    tile: 'bg-logo/15',
    ink: 'text-logo',
  },
  spreadsheet: {
    label: t('Tabelle'),
    icon: TableIcon,
    tile: 'bg-green-600/15',
    ink: 'text-green-600',
  },
  diagram: {
    label: t('Diagramm'),
    icon: GraphIcon,
    tile: 'bg-accent-blue/15',
    ink: 'text-accent-blue',
  },
  pdf: { label: t('PDF'), icon: FileTextIcon, tile: 'bg-destructive/15', ink: 'text-destructive' },
  image: {
    label: t('Bild'),
    icon: ImageIcon,
    tile: 'bg-accent-violet/15',
    ink: 'text-accent-violet',
  },
  video: { label: t('Video'), icon: FilmStripIcon, tile: 'bg-amber-600/15', ink: 'text-amber-600' },
  audio: {
    label: t('Audio'),
    icon: MusicNoteIcon,
    tile: 'bg-accent-cyan/15',
    ink: 'text-accent-cyan',
  },
  archive: {
    label: t('Archiv'),
    icon: FileZipIcon,
    tile: 'bg-muted',
    ink: 'text-muted-foreground',
  },
  font: {
    label: t('Schrift'),
    icon: TextTIcon,
    tile: 'bg-accent-violet/15',
    ink: 'text-accent-violet',
  },
  text: { label: t('Text'), icon: TextAaIcon, tile: 'bg-muted', ink: 'text-muted-foreground' },
  other: {
    label: t('Datei'),
    icon: FileIcon,
    tile: 'bg-muted',
    ink: 'text-muted-foreground',
  },
};

/**
 * Which app opens the file: a Markdown file Cloud itself as a page.
 * `null`: none – it belongs to an app on the computer.
 */
export function appFor(node: Pick<CloudNode, 'name' | 'fileType'>): 'page' | null {
  return isWriterMarkdown(node.name) ? 'page' : null;
}

export const CLOUD_SORTS = ['changed', 'name', 'size', 'type', 'person', 'place'] as const;
export type CloudSort = (typeof CLOUD_SORTS)[number];
const SORT_LABELS: Record<CloudSort, string> = {
  changed: t('Zuletzt geändert'),
  name: t('Name'),
  size: t('Größe'),
  type: t('Typ'),
  person: t('Person'),
  place: t('Ort'),
};
/** Those as a menu or a setting offers them. */
export const SORT_OPTIONS = CLOUD_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));
/** A list's header clicked twice: its column the other way round (`sortNodes`). */
export const SORT_TURNS = ['as-is', 'reversed'] as const;
export type SortTurn = (typeof SORT_TURNS)[number];

/** `columns` only where there are folders to step into (a place); elsewhere it shows as the list. */
export const CLOUD_VIEWS = ['list', 'tiles', 'columns'] as const;
export type CloudView = (typeof CLOUD_VIEWS)[number];
/** The view last switched to anywhere in Cloud: where a place has none of its own yet. */
export const CLOUD_VIEW_KEY = 'slider.cloud.view';

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** The order of „Typ“ among files: the kinds as `FILE_KINDS` lists them. */
const KIND_ORDER = Object.keys(FILE_KINDS);
const kindRank = (node: CloudNode) => KIND_ORDER.indexOf(node.fileType ?? 'other');

/**
 * When a row says it happened: in „Papierkorb“ when it was deleted, in „Zuletzt“ when it was opened
 * or changed, else its last change.
 */
export const shownAt = (node: CloudNode) => node.deleted?.at ?? node.recentAt ?? node.updatedAt;

/**
 * Folders first (they are places), then by the chosen order – or its reverse; „Typ“ also puts
 * each kind together, „Person“ goes by who changed it last, „Ort“ by where it lies – its area
 * (or whose own files) and the folders down to it (the lists' columns).
 */
export function sortNodes(
  nodes: readonly CloudNode[],
  sort: CloudSort,
  turn: SortTurn = 'as-is',
): CloudNode[] {
  const byName = (a: CloudNode, b: CloudNode) => collator.compare(a.name, b.name);
  const who = (node: CloudNode) => (node.deleted ? node.deleted.by : node.updatedBy).name;
  const where = (node: CloudNode) =>
    node.location
      ? [
          node.location.areaName ?? node.owner.name,
          ...node.location.folders.map((each) => each.name),
        ].join('/')
      : '';
  const ordered = (a: CloudNode, b: CloudNode) => {
    if (sort === 'name') return byName(a, b);
    if (sort === 'person') return collator.compare(who(a), who(b)) || byName(a, b);
    if (sort === 'place') return collator.compare(where(a), where(b)) || byName(a, b);
    if (sort === 'size') return b.sizeBytes - a.sizeBytes || byName(a, b);
    if (sort === 'type') return kindRank(a) - kindRank(b) || byName(a, b);
    return shownAt(b).localeCompare(shownAt(a)) || byName(a, b);
  };
  const order = (a: CloudNode, b: CloudNode) =>
    turn === 'reversed' ? ordered(b, a) : ordered(a, b);
  return [...nodes].sort((a, b) =>
    a.kind === b.kind ? order(a, b) : a.kind === 'folder' ? -1 : 1,
  );
}

/**
 * Areas among the files as folders, ordered as those are (`sortNodes`) by what one knows of them –
 * one's own always first, as in „Bereiche“ (`listedAreaRows`).
 */
export function sortAreas(
  areas: readonly CloudArea[],
  sort: CloudSort,
  turn: SortTurn = 'as-is',
): CloudArea[] {
  const byName = (a: CloudArea, b: CloudArea) => collator.compare(a.name, b.name);
  const ordered = (a: CloudArea, b: CloudArea) => {
    if (sort === 'size') return b.sizeBytes - a.sizeBytes || byName(a, b);
    if (sort === 'changed')
      return (b.activeAt ?? '').localeCompare(a.activeAt ?? '') || byName(a, b);
    return byName(a, b);
  };
  return [...areas].sort(
    (a, b) =>
      Number(b.personal) - Number(a.personal) ||
      (turn === 'reversed' ? ordered(b, a) : ordered(a, b)),
  );
}

/** The side bar's two widths: with names, or folded in to the icons alone. */
export const SIDEBAR_STATES = ['open', 'icons'] as const;
export const SIDEBAR_KEY = 'slider.cloud.sidebar';
/** The page has the room until one unfolds it (the user, 2026-12-28). */
export const SIDEBAR_DEFAULT = 'icons' satisfies (typeof SIDEBAR_STATES)[number];

/** How an agent made for one thing stands, in a few words. */
export function agentState(
  agent: Pick<CloudAgentSummary, 'summary' | 'ended' | 'openFiles'>,
): string {
  if (agent.openFiles > 0)
    return t('{{openFiles}} auf dem Schreibtisch', { openFiles: agent.openFiles });
  if (agent.ended === 'failed') return t('Nicht geschafft');
  if (agent.ended === 'stopped') return t('Gestoppt');
  return agent.summary === null ? t('Offen') : t('Fertig');
}
