import { KEPT_AREA_VIEWS } from '@slider/shared';
import { useMe } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ViewTitles, VIEW_NAMES } from '@/features/workspaces';
import { Avatar, Icon } from '@/ui';
import { useCloud } from '../hooks/useCloud';
import type { PlaceChrome } from './PlaceHome';

/*
 * „Privat“: one's own place in a workspace, shaped as an area – its Startseite, then one's own
 * files, to-dos and agents beside it (the user, 2026-12-15: „man hat direkt einfach quasi einen
 * eigenen Bereich“). Nothing of its own is stored: what only one sees already lies where it lay
 * („Meine Dateien“, its folder „Notizen“, to-dos in no area, agents not shared) – shown together.
 * Its views morph with an area's (the same names) and keep the areas' order.
 */

export const PRIVATE_NAME = 'Privat';

export type PrivateView = 'home' | 'files' | 'todos' | 'agents';

/** One's own picture, where an area has its mark. */
export function PrivateMark({ size }: { size: 'md' | 'lg' }) {
  const me = useMe().data?.viewer.author;
  return me ? (
    <Avatar author={me} size={size === 'lg' ? 32 : 24} nativeTitle={false} />
  ) : (
    <Icon name="person" size={size === 'lg' ? 24 : 18} />
  );
}

function PrivateViews({ current }: { current: PrivateView }) {
  const { workspace } = useCloud();
  return (
    <ViewTitles
      kept={KEPT_AREA_VIEWS}
      current={current}
      views={[
        {
          key: 'home',
          label: PRIVATE_NAME,
          to: routes.cloudPrivate(workspace.id),
          name: VIEW_NAMES.first,
        },
        {
          key: 'files',
          label: 'Dateien',
          to: routes.cloudPrivateFiles(workspace.id),
          name: VIEW_NAMES.files,
        },
        {
          key: 'todos',
          label: 'Aufgaben',
          to: routes.cloudPrivateTodos(workspace.id),
          name: VIEW_NAMES.todos,
        },
        {
          key: 'agents',
          label: 'Agenten',
          to: routes.cloudPrivateAgents(workspace.id),
          name: VIEW_NAMES.agents,
        },
      ]}
    />
  );
}

const DOC_TITLES: Record<PrivateView, string> = {
  home: PRIVATE_NAME,
  files: `${PRIVATE_NAME} | Dateien`,
  todos: `${PRIVATE_NAME} | Aufgaben`,
  agents: `${PRIVATE_NAME} | Agenten`,
};

/** A view of „Privat“'s title, mark, path and side bar row – as an area's pages have them. */
export function usePrivateChrome(current: PrivateView): Required<PlaceChrome> {
  const { workspace } = useCloud();
  return {
    docTitle: DOC_TITLES[current],
    title: <PrivateViews current={current} />,
    lead: <PrivateMark size="lg" />,
    barRow: routes.cloudPrivate(workspace.id),
    crumbs: [{ label: PRIVATE_NAME }],
  };
}
