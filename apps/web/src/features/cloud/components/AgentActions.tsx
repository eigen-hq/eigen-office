import { rowDotsClass } from '@/lib/page-row';
import { useState, type ReactNode } from 'react';
import {
  CLOUD_AGENT_TITLE_MAX,
  cloudAgentTitleSchema,
  type CloudAgentSummary,
} from '@slider/shared';
import { useDeleteCloudAgents, useRenameCloudAgent } from '@/lib/api';
import { withCount } from '@/lib/format';
import { useRenameField } from '@/hooks/use-rename-field';
import { useAgentPicture } from '../hooks/useAgentPicture';
import { useCloud } from '../hooks/useCloud';
import { useAgentShare } from './AgentShare';
import type { CloudPicks } from './CloudPage';
import { TitleInput } from '@/components/ui/title-input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** Whether an agent has a menu at all: its owner names and shares it, they or an admin delete it. */
export const hasAgentActions = (agent: CloudAgentSummary) => agent.mine || agent.canDelete;

/** „Agent löschen?“, „3 Agenten löschen?“ – the same question for one and for all those picked. */
function DeleteAgentsDialog({
  agents,
  onClose,
  onDeleted,
}: {
  agents: readonly CloudAgentSummary[];
  onClose: () => void;
  /** They are gone from the lists already: the page leaves here. */
  onDeleted?: (() => void) | undefined;
}) {
  const ui = useCloud();
  const remove = useDeleteCloudAgents(ui.workspace.id);
  const single = agents.length === 1;
  return (
    <ConfirmDialog
      onClose={onClose}
      title={
        single ? t('Agent löschen?') : t('{{agents}} Agenten löschen?', { agents: agents.length })
      }
      description={
        single ? (
          t(
            'Sein Chat und sein Schreibtisch sind dann weg. Was er angelegt und geändert hat, bleibt.',
          )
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
              {t(
                'Ihre Chats und Schreibtische sind dann weg. Was sie angelegt und geändert haben, bleibt.',
              )}
            </span>
          </div>
        )
      }
      confirmLabel={t('Löschen')}
      confirmIcon={TrashIcon}
      onConfirm={() => {
        onClose();
        // Their tiles are gone at once, and this dialog with them: the promise still says a refusal
        // (`mutate`'s own callbacks are dropped once their component is gone).
        remove
          .mutateAsync(agents.map((agent) => agent.id))
          .catch((error: Error) => ui.notify(error.message, 'danger'));
        onDeleted?.();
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
      label: t('Ausgewählte Agenten'),
      actions: (ids) => {
        const picked = pickedOf(ids);
        const deletable = picked.filter((agent) => agent.canDelete);
        return [
          {
            label: withCount(t('Löschen'), deletable.length, picked.length),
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
 * „Umbenennen“ in place, as a file's name does it: the name itself turns into a field.
 * Enter or leaving the field saves, Escape cancels; an empty or unchanged name just ends the edit.
 * The lists and its page show the new name at once; a refusal toasts and the old one is back.
 */
export function AgentTitleInput({
  agent,
  onDone,
  className,
}: {
  agent: Pick<CloudAgentSummary, 'id' | 'title'>;
  onDone: () => void;
  /** In a row: its name's size and weight – in a title it has the title's. */
  className?: string;
}) {
  const ui = useCloud();
  const rename = useRenameCloudAgent(ui.workspace.id);
  const [title, setTitle] = useState(agent.title);
  const field = useRenameField(() => {
    const parsed = cloudAgentTitleSchema.safeParse({ title });
    if (!parsed.success || parsed.data.title === agent.title) return;
    rename.mutate(
      { agentId: agent.id, title: parsed.data.title },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  }, onDone);
  return (
    <TitleInput
      {...field}
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      maxLength={CLOUD_AGENT_TITLE_MAX}
      aria-label={t('Name des Agenten')}
      className={className}
    />
  );
}

/**
 * The ⋯ menu of an agent, in its row and over its chat: „Umbenennen“, its picture and who
 * sees it, for its owner, and „Löschen“ for who may. The same actions open at `contextAt` for a right click.
 * Nothing for who can do neither – the list it stands in says whose it is.
 */
export function AgentActions({
  agent,
  contextAt,
  onContextClose,
  onRename,
  onDeleted,
  triggerSize,
}: {
  agent: CloudAgentSummary;
  /** In a list's row: as small as a mail's (28px), its dots near the row's edge. */
  triggerSize?: 'icon-sm' | undefined;
  contextAt: { x: number; y: number } | null;
  onContextClose: () => void;
  /** „Umbenennen“: the row or head turns its title into a field. */
  onRename: () => void;
  /** Its chat is open: left once it is gone. */
  onDeleted?: () => void;
}) {
  const ui = useCloud();
  const [deleting, setDeleting] = useState(false);
  const share = useAgentShare(agent);
  const picture = useAgentPicture(ui.workspace.id, ui.notify);
  const actions: MenuAction[] = [
    ...(agent.mine
      ? [
          {
            label: t('Umbenennen'),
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
            label: t('Löschen'),
            icon: <TrashIcon />,
            tone: 'danger',
            onSelect: () => setDeleting(true),
          } satisfies MenuAction,
        ]
      : []),
  ];
  if (actions.length === 0) return null;
  const label = t('Aktionen für „{{title}}“', { title: agent.title });
  return (
    <>
      <ActionMenu
        label={label}
        actions={actions}
        {...(triggerSize ? { triggerSize, className: rowDotsClass } : {})}
      />
      {contextAt && (
        <ActionContextMenu
          label={label}
          actions={actions}
          at={contextAt}
          onClose={onContextClose}
        />
      )}
      {deleting && (
        <DeleteAgentsDialog
          agents={[agent]}
          onClose={() => setDeleting(false)}
          onDeleted={onDeleted}
        />
      )}
      {share.dialog}
      {agent.mine && picture.parts}
    </>
  );
}
