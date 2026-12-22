import { SETTING_ICONS } from '@/components/setting-rows';

const GROUPS = [
  { id: 'nutzung', title: 'Nutzung', icon: SETTING_ICONS.nutzung },
  { id: 'allgemein', title: 'Allgemein', icon: SETTING_ICONS.allgemein },
  { id: 'dateien', title: 'Dateien', icon: SETTING_ICONS.dateien },
  { id: 'agenten', title: 'Agenten', icon: SETTING_ICONS.agenten },
  { id: 'ki', title: 'KI', icon: SETTING_ICONS.ki },
  { id: 'emoji', title: 'Emoji', icon: SETTING_ICONS.emoji },
  { id: 'mitglieder', title: 'Mitglieder', icon: SETTING_ICONS.mitglieder },
] as const;

/**
 * On eigen-platform the cell gives what these are about – its usage – and its one workspace's
 * members are its people: none of them here.
 */
const NOT_ON_PLATFORM: readonly string[] = ['nutzung', 'mitglieder'];

/** The groups of a workspace's settings (`WorkspaceRows`), in order: the page's side nav, the panel's tabs. */
export const workspaceGroups = (platform: boolean) =>
  GROUPS.filter((group) => !(platform && NOT_ON_PLATFORM.includes(group.id)));
