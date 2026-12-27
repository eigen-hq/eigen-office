import { CLOUD_TRASH_DAYS, type CloudNode, type CloudScope } from '@slider/shared';
import {
  ClockCounterClockwiseIcon,
  FolderIcon,
  RecycleIcon,
  StarIcon,
  UsersIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { useSearchParam } from '@/hooks/use-search-param';
import { CLOUD_LIST_PARAM } from '@/lib/routes';

/**
 * The tabs of „Dateien“ (`?liste=`, none given: the folders): what lies in the place open in the
 * title, what was opened or changed there last, one's „Favoriten“, what is shared, what was
 * deleted. All but the folders are lists across them.
 */
export const FILE_LISTS = [
  // Files and folders lie there, so not „Ordner“ (the user, 2026-12-25).
  { value: 'ordner', label: 'Alle', icon: FolderIcon, scope: null },
  { value: 'zuletzt', label: 'Zuletzt', icon: ClockCounterClockwiseIcon, scope: 'recent' },
  { value: 'favoriten', label: 'Favoriten', icon: StarIcon, scope: 'starred' },
  { value: 'geteilt', label: 'Geteilt', icon: UsersIcon, scope: 'shared' },
  // Post's sign for it.
  { value: 'papierkorb', label: 'Papierkorb', icon: RecycleIcon, scope: 'trash' },
] as const satisfies readonly {
  value: string;
  label: string;
  icon: PhosphorIcon;
  scope: CloudScope | null;
}[];
export type FileList = (typeof FILE_LISTS)[number]['value'];

/** What a list without anything in it says. */
export const EMPTY_LIST: Record<Exclude<FileList, 'ordner'>, { title: string; message: string }> = {
  zuletzt: {
    title: 'Noch nichts hier',
    message: 'Hier steht, was du zuletzt geöffnet hast und was sich zuletzt geändert hat.',
  },
  favoriten: {
    title: 'Noch keine Favoriten',
    message: 'Leg Dateien und Ordner über ihr Menü zu den Favoriten.',
  },
  geteilt: {
    title: 'Nichts geteilt',
    message: 'Hier steht, was andere mit dir teilen und was du teilst.',
  },
  papierkorb: {
    title: 'Nichts im Papierkorb',
    message: `Was du löschst, liegt hier noch ${CLOUD_TRASH_DAYS} Tage, mit allem, was darin war.`,
  },
};

/**
 * The open tab – one not there (nothing can be shared here) falls back to the folders. `shared` not
 * known yet (`undefined`): the tab asked for stands, the page does not change to it a moment later.
 */
export function useFileList(shared: boolean | undefined) {
  const [asked, ask] = useSearchParam(CLOUD_LIST_PARAM);
  const lists = FILE_LISTS.filter(
    (each) => each.value !== 'geteilt' || (shared ?? asked === 'geteilt'),
  );
  const list: FileList = lists.find((each) => each.value === asked)?.value ?? 'ordner';
  // What else the address says (the place, a file's details beside) stays through a switch.
  const setList = (next: FileList) => ask(next === 'ordner' ? null : next);
  return { lists, list, setList };
}

/** Two lists as one, each thing once. */
export const joined = (...lists: readonly (readonly CloudNode[])[]): CloudNode[] => [
  ...new Map(lists.flat().map((node) => [node.id, node])).values(),
];
