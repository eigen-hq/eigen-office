import { useEffect, useRef, useState } from 'react';
import { MAX_SIDE_BAR_PROFILE_NAME } from '@slider/shared';
import { ActionContextMenu, type MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Input } from '@/components/ui/input';
import type { useRowMenu } from '@/hooks/use-row-menu';
import { useSideBarProfiles, type SideBarProfile } from './useSideBarProfiles';
import {
  PencilSimpleIcon,
  PlusIcon,
  SidebarSimpleIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * „Anpassen“ is on: at the places, or at the profile's name – „Umbenennen“ (`name`), or one just made
 * (`new`), whose places come after it.
 */
export type SideBarEditing = 'places' | 'name' | 'new' | null;

/**
 * The side bar's menu, „Schnellwechsel“ (the user, 2026-12-25): the profiles, the one shown checked,
 * a plus for another while there are fewer than three, and what one does with the one shown. The app's name
 * held or right-clicked opens it, so does a right click anywhere on the bar.
 */
export function SideBarMenu({
  menu,
  onEditing,
}: {
  menu: ReturnType<typeof useRowMenu>;
  onEditing: (editing: SideBarEditing) => void;
}) {
  const { profiles, current, pick, canAdd, add, remove } = useSideBarProfiles();
  const [deleting, setDeleting] = useState<SideBarProfile | null>(null);
  const actions: MenuAction[] = [
    ...profiles.map((each) => ({
      key: each.id,
      label: each.name,
      icon: <SidebarSimpleIcon />,
      picked: each.id === current.id,
      onSelect: () => pick(each.id),
    })),
    ...(canAdd
      ? [
          {
            key: 'add',
            label: t('Neues Profil'),
            icon: <PlusIcon />,
            divider: true,
            onSelect: () => {
              add();
              onEditing('new');
            },
          },
        ]
      : []),
    {
      key: 'customize',
      label: t('Anpassen …'),
      icon: <SlidersHorizontalIcon />,
      divider: true,
      onSelect: () => onEditing('places'),
    },
    {
      key: 'rename',
      label: t('Umbenennen'),
      icon: <PencilSimpleIcon />,
      onSelect: () => onEditing('name'),
    },
    ...(current.own
      ? [
          {
            key: 'delete',
            label: t('Löschen'),
            icon: <TrashIcon />,
            tone: 'danger' as const,
            onSelect: () => setDeleting(current),
          },
        ]
      : []),
  ];
  return (
    <>
      {menu.at && (
        <ActionContextMenu
          label={t('Schnellwechsel')}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('„{{name}}“ löschen?', { name: deleting.name })}
          description={t('Die Orte der anderen Profile bleiben, wie sie sind.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove(deleting.id);
            setDeleting(null);
            onEditing(null);
          }}
        />
      )}
    </>
  );
}

/**
 * The name of the profile shown, typed where it stands while „Anpassen“ is on: kept with Enter or as the field is
 * left, Escape brings the old one back. Mounted per profile (`key`).
 */
export function SideBarProfileName({
  editing,
  onEditing,
}: {
  editing: SideBarEditing;
  onEditing: (editing: SideBarEditing) => void;
}) {
  const { current, rename } = useSideBarProfiles();
  const [name, setName] = useState(current.name);
  const ref = useRef<HTMLInputElement>(null);
  // Picked in a menu: a frame later, as „Anpassen“'s first handle – the menu is gone by then.
  const focus = editing === 'name' || editing === 'new';
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => ref.current?.select());
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  const save = () => {
    const next = name.trim();
    if (!next) return setName(current.name);
    if (next !== current.name) rename(current.id, next);
  };
  return (
    <Input
      ref={ref}
      aria-label={t('Name des Profils')}
      value={name}
      maxLength={MAX_SIDE_BAR_PROFILE_NAME}
      onChange={(event) => setName(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
          onEditing(editing === 'new' ? 'places' : null);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (name === current.name) onEditing(null);
          else setName(current.name);
        }
      }}
    />
  );
}
