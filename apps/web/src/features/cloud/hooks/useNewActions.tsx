import { type MenuAction } from '@/components/action-menu';
import { FileArrowUpIcon, FolderPlusIcon, FolderSimplePlusIcon } from '@phosphor-icons/react';
import { type CloudTarget, type CloudUi } from './useCloud';

/** What can be brought or made in a place: „Hinzufügen“ over the files. */
export function filesInto(ui: CloudUi, target: CloudTarget): MenuAction[] {
  return [
    {
      label: 'Dateien hochladen',
      icon: <FileArrowUpIcon />,
      onSelect: () => ui.pickAndUpload(target),
    },
    {
      label: 'Ordner hochladen',
      icon: <FolderSimplePlusIcon />,
      onSelect: () => ui.pickAndUpload(target, true),
    },
    { label: 'Neuer Ordner', icon: <FolderPlusIcon />, onSelect: () => ui.newFolder(target) },
  ];
}
