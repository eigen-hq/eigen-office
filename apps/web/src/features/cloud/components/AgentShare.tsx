import { cloudAccessAtLeast, type CloudAgentSummary, type CloudArea } from '@slider/shared';
import { useState } from 'react';
import { useShareCloudAgent } from '@/lib/api';
import { useCloud } from '../hooks/useCloud';
import { isWorkspaceOwn, withAreasAbove, withOwnArea } from '../lib/areas';
import { AreaMark } from './AreaMark';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type MenuAction } from '@/components/action-menu';
import { LockSimpleIcon, UsersFourIcon, UsersIcon } from '@phosphor-icons/react';

/**
 * Who sees an agent: its owner alone („Nur ich“ – it stays where it stands), the workspace, or
 * an area's people – then it stands in that area. A group's or a direct chat's own stays with its
 * people: nothing to pick. Its owner picks (`actions`, none for anyone
 * else); everyone else reads it. Shared, its memory starts empty: asked first where it has some
 * (`dialog`, shown by who shows the actions).
 */
export function useAgentShare(agent: CloudAgentSummary) {
  const ui = useCloud();
  const share = useShareCloudAgent(ui.workspace.id);
  const [asking, setAsking] = useState<{ areaId: string | null; said: string } | null>(null);
  const areas = ui.home?.areas ?? [];
  const area = areas.find((each) => each.id === agent.areaId) ?? null;
  const whose = agent.conversation
    ? agent.conversation.name
    : !agent.shared
      ? 'Nur ich'
      : agent.areaId
        ? (area?.name ?? 'Bereich')
        : 'Workspace';
  const mark =
    agent.shared && area ? (
      <AreaMark area={area} />
    ) : !agent.shared ? (
      <LockSimpleIcon className="size-4 shrink-0" />
    ) : agent.areaId || agent.conversation ? (
      <UsersFourIcon className="size-4 shrink-0" />
    ) : (
      <UsersIcon className="size-4 shrink-0" />
    );
  if (!agent.mine || agent.conversation)
    return { whose, mark, actions: [] as MenuAction[], dialog: null };

  const go = (shared: boolean, areaId: string | null, said: string) =>
    share.mutate(
      { agentId: agent.id, shared, areaId },
      {
        // It leaves the list it stood in: said, so it is found again.
        onSuccess: () => ui.notify(said),
        onError: (error) => ui.notify(error.message, 'danger'),
      },
    );
  const pick = (shared: boolean, areaId: string | null, said: string) => {
    if (shared === agent.shared && areaId === agent.areaId) return;
    if (shared && !agent.shared && agent.memoryFiles > 0) setAsking({ areaId, said });
    else go(shared, areaId, said);
  };
  const dialog = asking && (
    <ConfirmDialog
      onClose={() => setAsking(null)}
      title="Agenten teilen?"
      description="Sein Gedächtnis hat er nur für dich gefüllt. Damit nichts davon mitgeht, wird es gelöscht und beginnt leer."
      confirmLabel="Teilen"
      onConfirm={() => {
        setAsking(null);
        go(true, asking.areaId, asking.said);
      }}
    />
  );
  // An area's: where one may change things – the workspace's own is „Workspace“.
  const offers = (each: CloudArea) =>
    !isWorkspaceOwn(each) && !each.personal && cloudAccessAtLeast(each.access, 'edit');
  const listed = withAreasAbove(withOwnArea(ui.home) ?? [], offers);
  /** With the areas under it a level deeper: itself first, where it can be picked (`ChoiceGroup`). */
  const withUnder = (action: MenuAction, areaId: string | undefined, picks: boolean) => {
    const under = listed.filter((each) => each.parentId === areaId).map(toArea);
    if (under.length === 0) return action;
    const [first, ...others] = under;
    return {
      ...action,
      submenu: picks ? [action, { ...first!, divider: true }, ...others] : under,
    };
  };
  const toArea = (each: CloudArea): MenuAction =>
    withUnder(
      {
        key: each.id,
        label: each.name,
        // As wide as the icons above it, so the names stand in one line.
        icon: (
          <span className="flex size-4.5 items-center justify-center">
            <AreaMark area={each} />
          </span>
        ),
        onSelect: () => pick(true, each.id, `Alle im Bereich „${each.name}“ sehen den Agenten`),
      },
      each.id,
      offers(each),
    );
  const actions: MenuAction[] = [
    {
      label: 'Nur ich',
      icon: <LockSimpleIcon />,
      // It stays where it stands: in its area, or in none.
      onSelect: () => pick(false, agent.areaId, 'Nur du siehst den Agenten'),
    },
    withUnder(
      {
        label: 'Workspace',
        icon: <UsersIcon />,
        onSelect: () => pick(true, null, 'Alle im Workspace sehen den Agenten'),
      },
      areas.find(isWorkspaceOwn)?.id,
      true,
    ),
    ...listed
      .filter(
        (each) => !isWorkspaceOwn(each) && !listed.some((other) => other.id === each.parentId),
      )
      .map(toArea),
  ];
  return { whose, mark, actions, dialog };
}
