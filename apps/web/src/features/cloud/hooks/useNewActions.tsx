import { useNavigate } from 'react-router';
import { NEW_MAIL, useSenderOrNull } from '@/features/sender';
import { canCreateDecks } from '@/features/workspaces';
import { routes } from '@/lib/routes';
import { useShownEvent } from '../components/calendar/EventPanel';
import { isWorkspaceOwn } from '../lib/areas';
import { useCloud, type CloudTarget, type CloudUi } from './useCloud';
import { type MenuAction } from '@/components/action-menu';
import {
  CalendarBlankIcon,
  EnvelopeSimpleIcon,
  FileArrowUpIcon,
  FolderPlusIcon,
  FolderSimplePlusIcon,
  ListChecksIcon,
  RobotIcon,
  UsersFourIcon,
  UsersIcon,
  VideoCameraIcon,
} from '@phosphor-icons/react';

/** What can be brought or made in a place: the first of „Neu“, and „Hinzufügen“ over the files. */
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

/**
 * „Neu“: what can be made or brought here – into the open folder or area. One list for the side
 * bar's menu. A `divider` starts the
 * next group: what lands in the place, what is made, what is to be done and when, a conversation.
 */
export function useCloudNewActions(): MenuAction[] {
  const ui = useCloud();
  const sender = useSenderOrNull();
  const navigate = useNavigate();
  const event = useShownEvent();
  const { workspace, place } = ui;
  const makes = canCreateDecks(workspace.role);
  // An area open (not a folder in it): its own Aufgaben and Agenten; else the overviews.
  const area = place.areaId ? ui.home?.areas.find((each) => each.id === place.areaId) : undefined;
  const made: MenuAction[] = [
    ...(ui.home?.canCreateAreas
      ? [{ label: 'Neuer Bereich', icon: <UsersFourIcon />, onSelect: () => ui.newArea() }]
      : []),
  ];
  const done: MenuAction[] = [
    {
      label: 'Neue Aufgabe',
      icon: <ListChecksIcon />,
      onSelect: () =>
        // There, the field over the list takes the focus, ready to type.
        void navigate(
          area ? routes.cloudAreaTodos(workspace.id, area.id) : routes.cloudTodos(workspace.id),
          { state: { newTodo: true } },
        ),
    },
    {
      label: 'Neuer Termin',
      icon: <CalendarBlankIcon />,
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE') }),
    },
    {
      label: 'Neues Meeting',
      icon: <VideoCameraIcon />,
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE'), meeting: true }),
    },
    ...(makes
      ? [
          {
            label: 'Neuer Agent',
            icon: <RobotIcon />,
            onSelect: () =>
              void navigate(
                area && !isWorkspaceOwn(area)
                  ? routes.cloudAreaAgents(workspace.id, area.id)
                  : routes.cloudAgents(workspace.id),
                // On „Agenten“ the order's field opens.
                { state: { newAgent: true } },
              ),
          },
        ]
      : []),
  ];
  const talk: MenuAction[] = sender
    ? [
        {
          label: 'Neue Gruppe',
          icon: <UsersIcon />,
          onSelect: () => void navigate(sender.newPath('gruppe')),
        },
        {
          label: 'Neue Mail',
          icon: <EnvelopeSimpleIcon />,
          onSelect: () => void navigate(sender.mailThreadPath(NEW_MAIL)),
        },
      ]
    : [];
  const startsGroup = (group: MenuAction[]) =>
    group.map((action, index) => (index === 0 ? { ...action, divider: true } : action));
  return [
    ...filesInto(ui, place),
    ...startsGroup(made),
    ...startsGroup(done),
    ...startsGroup(talk),
  ];
}
