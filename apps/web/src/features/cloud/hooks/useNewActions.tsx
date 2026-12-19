import { useNavigate } from 'react-router';
import { NEW_MAIL, useSenderOrNull } from '@/features/sender';
import { canCreateDecks } from '@/features/workspaces';
import { routes } from '@/lib/routes';
import { useShownEvent } from '../components/calendar/EventPanel';
import { isWorkspaceOwn } from '../lib/areas';
import { useCloud } from './useCloud';
import { type MenuAction } from '@/components/action-menu';
import {
  CalendarIcon,
  FileUpIcon,
  FolderPlusIcon,
  FolderUpIcon,
  ListChecksIcon,
  MailIcon,
  UsersIcon,
  VideoIcon,
  BoxesIcon,
  BotIcon,
} from 'lucide-react';

/**
 * „Neu“: what can be made or brought here – into the open folder or area. One list for the side
 * bar's menu, the search palette's commands and the command panel (⌘K). A `divider` starts the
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
      ? [{ label: 'Neuer Bereich', icon: <BoxesIcon />, onSelect: () => ui.newArea() }]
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
      icon: <CalendarIcon />,
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE') }),
    },
    {
      label: 'Neues Meeting',
      icon: <VideoIcon />,
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE'), meeting: true }),
    },
    ...(makes
      ? [
          {
            label: 'Neuer Agent',
            icon: <BotIcon />,
            onSelect: () =>
              void navigate(
                area && !isWorkspaceOwn(area)
                  ? routes.cloudAreaAgents(workspace.id, area.id)
                  : routes.cloudAgents(workspace.id),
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
          icon: <MailIcon />,
          onSelect: () => void navigate(sender.mailThreadPath(NEW_MAIL)),
        },
      ]
    : [];
  const startsGroup = (group: MenuAction[]) =>
    group.map((action, index) => (index === 0 ? { ...action, divider: true } : action));
  return [
    { label: 'Dateien hochladen', icon: <FileUpIcon />, onSelect: () => ui.pickAndUpload(place) },
    {
      label: 'Ordner hochladen',
      icon: <FolderUpIcon />,
      onSelect: () => ui.pickAndUpload(place, true),
    },
    { label: 'Neuer Ordner', icon: <FolderPlusIcon />, onSelect: () => ui.newFolder(place) },
    ...startsGroup(made),
    ...startsGroup(done),
    ...startsGroup(talk),
  ];
}
