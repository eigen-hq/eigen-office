import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMatch, useNavigate } from 'react-router';
import {
  CLOUD_AGENT_TITLE_MAX,
  cloudAgentTitleSchema,
  type CloudAgentSummary,
  type SenderAgent,
} from '@slider/shared';
import { useDeleteCloudAgent, useDeleteCloudAgents, useRenameCloudAgent } from '@/lib/api';
import { withCount } from '@/lib/format';
import { useAgentPicture } from '../hooks/useAgentPicture';
import { useCloud } from '../hooks/useCloud';
import { useAgentShare } from './AgentShare';
import type { CloudPicks } from './CloudPage';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';

/** Whether an agent has a menu at all: its owner names and shares it, they or an admin delete it. */
export const hasAgentActions = (agent: CloudAgentSummary) => agent.mine || agent.canDelete;

/**
 * „Agent löschen?“ – asked the same on its page, in a list and on its chat in a side bar (Cloud's
 * and Sender's, hence no `useCloud` here).
 */
export function DeleteAgentDialog({
  agent,
  workspaceId,
  notify,
  onClose,
  onDeleted,
}: {
  agent: Pick<CloudAgentSummary, 'id'>;
  workspaceId: string;
  notify: (message: string, tone?: 'danger') => void;
  onClose: () => void;
  /** It is gone from the lists already: the page leaves here. */
  onDeleted?: () => void;
}) {
  const remove = useDeleteCloudAgent(workspaceId);
  return (
    <ConfirmDialog
      onClose={onClose}
      title="Agent löschen?"
      description="Sein Chat und sein Schreibtisch sind dann weg. Was er angelegt und geändert hat, bleibt."
      confirmLabel="Löschen"
      confirmIcon={TrashIcon}
      onConfirm={() => {
        onClose();
        // Its tile is gone at once, and this dialog with it: the promise still says how it went
        // (`mutate`'s own callbacks are dropped once their component is gone).
        remove.mutateAsync(agent.id).then(
          () => notify('Agent gelöscht'),
          (error: Error) => notify(error.message, 'danger'),
        );
        onDeleted?.();
      }}
    />
  );
}

/** „3 Agenten löschen?“ – the same question as for one, asked once for all those picked. */
function DeleteAgentsDialog({
  agents,
  onClose,
}: {
  agents: readonly CloudAgentSummary[];
  onClose: () => void;
}) {
  const ui = useCloud();
  const remove = useDeleteCloudAgents(ui.workspace.id);
  const single = agents.length === 1;
  return (
    <ConfirmDialog
      onClose={onClose}
      title={single ? 'Agent löschen?' : `${agents.length} Agenten löschen?`}
      description={
        single ? (
          'Sein Chat und sein Schreibtisch sind dann weg. Was er angelegt und geändert hat, bleibt.'
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-0.5 text-foreground">
              {agents.map((agent) => (
                <li key={agent.id} className="truncate">
                  „{agent.title}“
                </li>
              ))}
            </ul>
            <span>
              Ihre Chats und Schreibtische sind dann weg. Was sie angelegt und geändert haben,
              bleibt.
            </span>
          </div>
        )
      }
      confirmLabel="Löschen"
      confirmIcon={TrashIcon}
      onConfirm={() => {
        onClose();
        // Their tiles are gone at once: the toast says how it went, as for one.
        remove.mutateAsync(agents.map((agent) => agent.id)).then(
          () => ui.notify(single ? 'Agent gelöscht' : `${agents.length} Agenten gelöscht`),
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }}
    />
  );
}

/**
 * Agents picked together on a list of them („Agenten“, an area's): what `CloudPage` picks
 * instead of files, and what can be done with them – „Löschen“, for those one may delete.
 * `agents`: those shown, in their order. Show `dialog` on the page: the tiles go before it does.
 */
export function useAgentPicks(agents: readonly CloudAgentSummary[]): {
  picks: CloudPicks;
  dialog: ReactNode;
} {
  const [deleting, setDeleting] = useState<readonly CloudAgentSummary[] | null>(null);
  const pickedOf = (ids: readonly string[]) => agents.filter((agent) => ids.includes(agent.id));
  return {
    picks: {
      ids: agents.map((agent) => agent.id),
      label: 'Ausgewählte Agenten',
      actions: (ids) => {
        const picked = pickedOf(ids);
        const deletable = picked.filter((agent) => agent.canDelete);
        return [
          {
            label: withCount('Löschen', deletable.length, picked.length),
            icon: <TrashIcon />,
            tone: 'danger',
            disabled: deletable.length === 0,
            onSelect: () => setDeleting(deletable),
          },
        ];
      },
      // As for files: ⌫ only when all of them are one's to delete.
      remove: (ids) => {
        const picked = pickedOf(ids);
        return picked.length > 0 && picked.every((agent) => agent.canDelete)
          ? () => setDeleting(picked)
          : undefined;
      },
    },
    dialog: deleting && <DeleteAgentsDialog agents={deleting} onClose={() => setDeleting(null)} />,
  };
}

/**
 * „Löschen“ in an agent's chat menu in a side bar (Cloud's and Sender's), for who may: the same
 * question as on its page; its chat open, the page goes to `homePath`.
 */
export function useDeleteAgentAction({
  agent,
  to,
  homePath,
  workspaceId,
  notify,
}: {
  agent: Pick<SenderAgent, 'id' | 'canDelete'> | null;
  /** Its chat's path – open, it is left once it is gone. */
  to: string;
  homePath: string;
  workspaceId: string;
  notify: (message: string, tone?: 'danger') => void;
}): { actions: MenuAction[]; dialog: ReactNode } {
  const [deleting, setDeleting] = useState(false);
  const open = useMatch({ path: to, end: false }) !== null;
  const navigate = useNavigate();
  if (!agent?.canDelete) return { actions: [], dialog: null };
  return {
    actions: [
      { label: 'Löschen', icon: <TrashIcon />, tone: 'danger', onSelect: () => setDeleting(true) },
    ],
    dialog: deleting && (
      <DeleteAgentDialog
        agent={agent}
        workspaceId={workspaceId}
        notify={notify}
        onClose={() => setDeleting(false)}
        onDeleted={open ? () => void navigate(homePath, { replace: true }) : undefined}
      />
    ),
  };
}

/**
 * „Umbenennen“ in place, as a file's name does it: the name itself turns into a field.
 * Enter or leaving the field saves, Escape cancels; an empty or unchanged name just ends the edit.
 * The lists and its page show the new name at once; a refusal toasts and the old one is back.
 */
export function AgentTitleInput({
  agent,
  onDone,
}: {
  agent: Pick<CloudAgentSummary, 'id' | 'title'>;
  /** The edit ended; `hadFocus`: by Enter or Escape, not by leaving the field. */
  onDone: (hadFocus: boolean) => void;
}) {
  const ui = useCloud();
  const rename = useRenameCloudAgent(ui.workspace.id);
  const [title, setTitle] = useState(agent.title);
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    settled.current = true;
    onDone(document.activeElement === ref.current);
  };
  const save = () => {
    if (settled.current) return;
    const parsed = cloudAgentTitleSchema.safeParse({ title });
    if (!parsed.success || parsed.data.title === agent.title) return finish();
    rename.mutate(
      { agentId: agent.id, title: parsed.data.title },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
    finish();
  };
  return (
    <Input
      ref={ref}
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish();
        }
      }}
      // The browser's own menu (paste …) instead of the agent's.
      onContextMenu={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      maxLength={CLOUD_AGENT_TITLE_MAX}
      aria-label="Name des Agenten"
      className="w-full min-w-0"
    />
  );
}

/**
 * The ⋯ menu of an agent's tile or row: „Umbenennen“, its picture and who
 * sees it, for its owner, and „Löschen“ for who may. The same actions open at `contextAt` for a right click.
 * Nothing for who can do neither – the list it stands in says whose it is.
 */
export function AgentActions({
  agent,
  contextAt,
  onContextClose,
  onRename,
  triggerSize,
}: {
  agent: CloudAgentSummary;
  /** In a list's row: as small as a mail's (28px), its dots near the row's edge. */
  triggerSize?: 'icon-sm' | undefined;
  contextAt: { x: number; y: number } | null;
  onContextClose: () => void;
  /** „Umbenennen“: the tile or row turns its title into a field. */
  onRename: () => void;
}) {
  const ui = useCloud();
  const [deleting, setDeleting] = useState(false);
  const share = useAgentShare(agent);
  const picture = useAgentPicture(ui.workspace.id, ui.notify);
  const actions: MenuAction[] = [
    ...(agent.mine
      ? [
          {
            label: 'Umbenennen',
            icon: <PencilSimpleIcon />,
            onSelect: onRename,
          } satisfies MenuAction,
          ...picture.actionsFor(agent.id),
        ]
      : []),
    ...share.actions,
    ...(agent.canDelete
      ? [
          {
            label: 'Löschen',
            icon: <TrashIcon />,
            tone: 'danger',
            onSelect: () => setDeleting(true),
          } satisfies MenuAction,
        ]
      : []),
  ];
  if (actions.length === 0) return null;
  const label = `Aktionen für „${agent.title}“`;
  return (
    <>
      <ActionMenu label={label} actions={actions} {...(triggerSize ? { triggerSize } : {})} />
      {contextAt && (
        <ActionContextMenu
          label={label}
          actions={actions}
          at={contextAt}
          onClose={onContextClose}
        />
      )}
      {deleting && (
        <DeleteAgentDialog
          agent={agent}
          workspaceId={ui.workspace.id}
          notify={ui.notify}
          onClose={() => setDeleting(false)}
        />
      )}
      {share.dialog}
      {agent.mine && picture.parts}
    </>
  );
}
