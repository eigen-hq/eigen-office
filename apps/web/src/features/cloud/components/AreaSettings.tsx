import type { ReactNode } from 'react';
import type { CloudArea, MailboxCover } from '@slider/shared';
import {
  GearSixIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  TrashIcon,
  UsersFourIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { useCoverActions } from '@/components/cover-actions';
import { useSetCloudAreaCover } from '@/lib/api';
import { useCloud } from '../hooks/useCloud';
import { hasAreaAccess } from './AreaDialog';
import { canHaveAreasUnder, isWorkspaceOwn, withOwnArea } from '../lib/areas';

/**
 * An area's one menu at its head's end, on each of its tabs – as Post's „Einstellungen“ (the
 * user, 2026-12-21): areas under it, its people, its name, deleting it, and its picture. Only for
 * who manages it; the workspace's own keeps its people and stays, one's own is one's alone.
 */
export function useAreaSettings(
  area: CloudArea | null,
  /** Without „Neuer Unterbereich“: where areas are only picked. */
  { canCreate = true }: { canCreate?: boolean } = {},
): {
  menu: ReactNode;
  /** The banner the menu's focus is on, over the head in its place till it moves on. */
  preview: MailboxCover | null;
  /** The menu's items, for the same menu at the pointer on its row (`AreaContextMenu`). */
  actions: MenuAction[];
  /** The picture's picker, kept mounted while it is open. */
  picker: ReactNode;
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
  if (!area || area.access !== 'manage')
    return { menu: null, preview: null, actions: [], picker: null };
  const areas = withOwnArea(ui.home) ?? [];
  const actions: MenuAction[] = [
    ...(canCreate && canHaveAreasUnder(areas, area)
      ? [{ label: 'Neuer Unterbereich', icon: <UsersFourIcon />, onSelect: () => ui.newArea(area) }]
      : []),
    ...(area.root || area.personal
      ? []
      : [{ label: 'Personen …', icon: <UsersIcon />, onSelect: () => ui.areaPeople(area) }]),
    // Its name typed in its own row in the column, as a new one's (the user, 2026-12-21).
    { label: 'Umbenennen', icon: <PencilSimpleIcon />, onSelect: () => ui.renameArea(area) },
    ...(hasAreaAccess(area)
      ? [{ label: 'Zugriff …', icon: <LockSimpleIcon />, onSelect: () => ui.editArea(area) }]
      : []),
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
    actions,
    picker: cover.picker,
  };
}

/**
 * The same menu at the pointer, on an area's row in the column (the user, 2026-12-21): a right
 * click, Shift+F10 or a long press. Stays mounted with its area once closed, so a picker it
 * opened stays too.
 */
export function AreaContextMenu({
  area,
  at,
  canCreate,
  onClose,
}: {
  area: CloudArea | null;
  at: { x: number; y: number } | null;
  canCreate?: boolean;
  onClose: () => void;
}) {
  const settings = useAreaSettings(area, { canCreate });
  return (
    <>
      {area && at && settings.actions.length > 0 && (
        <ActionContextMenu
          label={`Aktionen für den Bereich ${area.name}`}
          actions={settings.actions}
          at={at}
          onClose={onClose}
        />
      )}
      {settings.picker}
    </>
  );
}
