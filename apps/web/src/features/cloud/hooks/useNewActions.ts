import { useNavigate } from 'react-router';
import { NEW_MAIL, useSenderOrNull } from '@/features/sender';
import { canCreateDecks } from '@/features/workspaces';
import { useCreateBlankDeck, useCreateDiagram, useCreateDocument } from '@/lib/api';
import { routes } from '@/lib/routes';
import type { MenuAction } from '@/ui';
import { useShownEvent } from '../components/calendar/EventPanel';
import { isWorkspaceOwn } from '../lib/areas';
import { useCloud, type CloudTarget } from './useCloud';

/**
 * The files that can be made right there – a presentation, a document, a diagram – into `place`;
 * for who only looks, none. The „Neu“ menu has them and opens the new one; the page's own menu (a
 * right click beside the files) has them with `stay`: the new file lies in the folder or area
 * open, the page stays – a presentation then starts blank, not on „Neue Präsentation“'s page.
 */
export function useCloudMakeActions(
  place: CloudTarget | null,
  { stay = false }: { stay?: boolean } = {},
): MenuAction[] {
  const ui = useCloud();
  const navigate = useNavigate();
  const createDocument = useCreateDocument(ui.workspace.id);
  const createDiagram = useCreateDiagram(ui.workspace.id);
  const createDeck = useCreateBlankDeck(ui.workspace.id);
  const { workspace } = ui;
  if (!place || !canCreateDecks(workspace.role)) return [];
  const where = {
    ...(place.parentId ? { parentId: place.parentId } : {}),
    ...(place.areaId ? { areaId: place.areaId } : {}),
  };
  const onError = (error: Error) => ui.notify(error.message, 'danger');
  const newDocument = () =>
    createDocument.mutate(
      { template: 'plain', ...where },
      {
        onSuccess: (document) => {
          if (!stay) void navigate(routes.document(document.id));
        },
        onError,
      },
    );
  const newDiagram = () =>
    createDiagram.mutate(where, {
      onSuccess: (diagram) => {
        if (!stay) void navigate(routes.diagram(diagram.id));
      },
      onError,
    });
  return [
    {
      label: 'Neue Präsentation',
      icon: 'slideshow',
      onSelect: stay
        ? () => createDeck.mutate(where, { onError })
        : () => void navigate(routes.newReview(workspace.id, place)),
    },
    { label: 'Neues Dokument', icon: 'article', onSelect: newDocument },
    { label: 'Neues Diagramm', icon: 'accountTree', onSelect: newDiagram },
  ];
}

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
    ...useCloudMakeActions(place),
    ...(ui.home?.canCreateAreas
      ? [{ label: 'Neuer Bereich', icon: 'workspaces', onSelect: () => ui.newArea() }]
      : []),
  ];
  const done: MenuAction[] = [
    {
      label: 'Neue Aufgabe',
      icon: 'checklist',
      onSelect: () =>
        // There, the field over the list takes the focus, ready to type.
        void navigate(
          area ? routes.cloudAreaTodos(workspace.id, area.id) : routes.cloudTodos(workspace.id),
          { state: { newTodo: true } },
        ),
    },
    {
      label: 'Neuer Termin',
      icon: 'event',
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE') }),
    },
    {
      label: 'Neues Meeting',
      icon: 'videocam',
      onSelect: () => event.create({ day: new Date().toLocaleDateString('sv-SE'), meeting: true }),
    },
    ...(makes
      ? [
          {
            label: 'Neuer Agent',
            icon: 'autoAwesome',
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
          icon: 'groups',
          onSelect: () => void navigate(sender.newPath('gruppe')),
        },
        {
          label: 'Neue Mail',
          icon: 'mail',
          onSelect: () => void navigate(sender.mailThreadPath(NEW_MAIL)),
        },
      ]
    : [];
  const startsGroup = (group: MenuAction[]) =>
    group.map((action, index) => (index === 0 ? { ...action, divider: true } : action));
  return [
    { label: 'Dateien hochladen', icon: 'uploadFile', onSelect: () => ui.pickAndUpload(place) },
    {
      label: 'Ordner hochladen',
      icon: 'driveFolderUpload',
      onSelect: () => ui.pickAndUpload(place, true),
    },
    { label: 'Neuer Ordner', icon: 'createNewFolder', onSelect: () => ui.newFolder(place) },
    ...startsGroup(made),
    ...startsGroup(done),
    ...startsGroup(talk),
  ];
}
