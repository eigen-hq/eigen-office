import { type MenuAction } from '@/components/action-menu';
import { FileArrowUpIcon, FolderPlusIcon, FolderSimplePlusIcon } from '@phosphor-icons/react';
import { type CloudTarget, type CloudUi } from './useCloud';
import { t } from '@/lib/i18n';

/** What can be brought or made in a place: „Hinzufügen“ over the files. */
export function filesInto(ui: CloudUi, target: CloudTarget): MenuAction[] {
  return [
    {
      label: t('Dateien hochladen'),
      icon: <FileArrowUpIcon />,
      onSelect: () => ui.pickAndUpload(target),
    },
    {
      label: t('Ordner hochladen'),
      icon: <FolderSimplePlusIcon />,
      onSelect: () => ui.pickAndUpload(target, true),
    },
    { label: t('Neuer Ordner'), icon: <FolderPlusIcon />, onSelect: () => ui.newFolder(target) },
  ];
}
