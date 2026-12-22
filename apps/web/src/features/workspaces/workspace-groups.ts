import type { Workspace } from '@slider/shared';
import { SETTING_ICONS } from '@/components/setting-rows';

/**
 * The groups of a workspace's settings (`WorkspaceRows`), in order: the panel's tabs. What one sets
 * comes first, the numbers last. On eigen-platform the workspace's members are its people and its
 * usage is told there: no members here, the numbers only for admins (what lies in which area).
 */
export const workspaceGroups = (platform: boolean, role: Workspace['role']) => [
  { id: 'allgemein', title: 'Allgemein', icon: SETTING_ICONS.allgemein },
  ...(platform ? [] : [{ id: 'mitglieder', title: 'Mitglieder', icon: SETTING_ICONS.mitglieder }]),
  { id: 'ki', title: 'KI', icon: SETTING_ICONS.ki },
  { id: 'emoji', title: 'Emoji', icon: SETTING_ICONS.emoji },
  ...(platform && role !== 'admin'
    ? []
    : [{ id: 'nutzung', title: 'Speicher', icon: SETTING_ICONS.nutzung }]),
];
