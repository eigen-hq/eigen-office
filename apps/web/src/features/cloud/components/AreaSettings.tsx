import type { ReactNode } from 'react';
import type { CloudArea, MailboxCover } from '@slider/shared';
import {
  GearSixIcon,
  PencilSimpleIcon,
  TrashIcon,
  UsersFourIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { useCoverActions } from '@/components/cover-actions';
import { useSetCloudAreaCover } from '@/lib/api';
import { useCloud } from '../hooks/useCloud';
import { canHaveAreasUnder, isWorkspaceOwn, withOwnArea } from '../lib/areas';

/**
 * An area's one menu at its head's end, on each of its tabs – as Post's „Einstellungen“ (the
 * user, 2026-12-21): areas under it, its people, its name, deleting it, and its picture. Only for
 * who manages it; the workspace's own keeps its people and stays, one's own is one's alone.
 */
export function useAreaSettings(area: CloudArea | null): {
  menu: ReactNode;
  /** The banner the menu's focus is on, over the head in its place till it moves on. */
  preview: MailboxCover | null;
} {
  const ui = useCloud();
  const setCover = useSetCloudAreaCover(ui.workspace.id);
  const cover = useCoverActions(!!area?.cover, (choice) => {
    if (!area) return;
    setCover.mutate(
      {
        id: area.id,
        file: choice && 'file' in choice ? choice.file : null,
        ...(choice && 'preset' in choice && { preset: choice.preset }),
      },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  });
  if (!area || area.access !== 'manage') return { menu: null, preview: null };
  const areas = withOwnArea(ui.home) ?? [];
  const actions: MenuAction[] = [
    ...(canHaveAreasUnder(areas, area)
      ? [{ label: 'Neuer Unterbereich', icon: <UsersFourIcon />, onSelect: () => ui.newArea(area) }]
      : []),
    ...(area.root || area.personal
      ? []
      : [{ label: 'Personen …', icon: <UsersIcon />, onSelect: () => ui.areaPeople(area) }]),
    // Its name typed in its own row in the column, as a new one's (the user, 2026-12-21).
    { label: 'Umbenennen', icon: <PencilSimpleIcon />, onSelect: () => ui.renameArea(area) },
    // One's own too: its name, words and colour are one's own (the user, 2026-12-21).
    {
      label: 'Bereich bearbeiten',
      icon: <PencilSimpleIcon />,
      onSelect: () => ui.editArea(area),
    },
    ...cover.actions.map((action, index) => (index === 0 ? { ...action, divider: true } : action)),
    ...(isWorkspaceOwn(area) || area.personal
      ? []
      : [
          {
            label: 'Löschen',
            icon: <TrashIcon />,
            tone: 'danger' as const,
            divider: true,
            onSelect: () => ui.deleteArea(area),
          },
        ]),
  ];
  return {
    menu: (
      <>
        <ActionMenu label="Einstellungen" triggerIcon={GearSixIcon} actions={actions} />
        {cover.picker}
      </>
    ),
    preview: cover.preview,
  };
}
