import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { CloudArea } from '@slider/shared';
import { HeadButton } from '@/components/head-button';
import { Fold } from '@/components/motion';
import { ListBoxHeader, ListBoxSection, ListBoxSeparator } from '@/components/ui/list-box';
import { useCloudAgents, useOrderCloudAgent, useOrderStandingAgent } from '@/lib/api';
import { draftKeys, draftOf } from '@/lib/drafts';
import { canCreateDecks } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { useOpenedAgent } from '../hooks/useOpenedAgent';
import { keptAgents, OWN_AGENT } from '../lib/agents';
import { AgentAvatar } from './AgentAvatar';
import { AgentComposer } from './AgentComposer';
import { Picker, PickItem, PickList } from './todos/TodoList';
import { CaretDownIcon, ListPlusIcon, RobotIcon } from '@phosphor-icons/react';

/*
 * „Neuer Auftrag“ on „Agenten“ and in an area: the button in the row under the title, as „Neue
 * Aufgabe“ and „Neue Notiz“, and the field it opens over the agents, with whom it goes to in it. In
 * The chats' „Neu“ the field alone. A new agent only where one is picked („Neuer Agent“).
 */

/** Picked in place of one that is there: an agent of its own for this one thing. */
const NEW_AGENT = ':neu';

/**
 * Whether the order's field stands open – with „Neuer Auftrag“, and while an order begun waits in
 * it – and whom it goes to: one's own agent, in an area (`area`) the one of its channels where there
 * is one – unless another is picked.
 */
export function useAgentOrdering(area: CloudArea | null = null) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const list = keptAgents(
    agents,
    ui.home,
    ui.workspace.name,
    canCreateDecks(ui.workspace.role),
  ).filter((each) => each.orders);
  const home =
    list.find((each) => area && each.agent?.standing && each.agent.areaId === area.id)?.key ??
    OWN_AGENT;
  // Another area opened: its own agent again.
  const at = area?.id ?? null;
  const [picked, setPicked] = useState<{ at: string | null; key: string } | null>(null);
  const key = picked && picked.at === at ? picked.key : home;
  const fresh = key === NEW_AGENT;
  // An area's own draft, the workspace's and one's own the same one.
  const own = area && !area.root ? area : null;
  const draft = draftKeys.newAgent(ui.workspace.id, own?.id);
  const begun = () => draftOf(draft).trim() !== '';
  const [open, setOpen] = useState(begun);
  // Another place on the same page: by its own draft.
  const [shown, setShown] = useState(draft);
  if (shown !== draft) {
    setShown(draft);
    setOpen(begun());
  }
  return {
    list,
    to: list.find((each) => each.key === key) ?? null,
    fresh,
    area: own,
    draft,
    open,
    setOpen,
    /** Whether something can be ordered from here at all. */
    can: list.length > 0,
    pick: (next: string) => setPicked({ at, key: next }),
  };
}

type Ordering = ReturnType<typeof useAgentOrdering>;

export function NewOrderButton({
  ordering,
  word = 'Neu',
}: {
  ordering: Ordering;
  /** Under its icon in the phone's bar, where „Neuer Agent“ stands beside it. */
  word?: string;
}) {
  return (
    <HeadButton
      label="Neuer Auftrag"
      word={word}
      icon={ListPlusIcon}
      onPress={() => ordering.setOpen(true)}
    />
  );
}

/** Who the order goes to – grouped by who reads along. */
function AgentPicker({ ordering }: { ordering: Ordering }) {
  const { list, to, fresh, pick } = ordering;
  const groups = [
    { title: 'Nur du liest mit', list: list.filter((each) => !each.agent?.shared) },
    { title: 'Andere lesen mit', list: list.filter((each) => each.agent?.shared) },
  ].filter((group) => group.list.length > 0);
  const name = fresh ? 'Neuer Agent' : (to?.name ?? '');
  return (
    <Picker
      wide
      fluid
      label={`Geht an: ${name}`}
      disabled={false}
      trigger={
        <>
          {fresh ? <RobotIcon /> : to && <AgentAvatar id={to.agentId} />}
          <span className="truncate">{name}</span>
          <CaretDownIcon data-icon="inline-end" />
        </>
      }
    >
      {(close) => (
        <PickList
          label="Agent"
          picked={[fresh ? NEW_AGENT : (to?.key ?? '')]}
          onPick={(key) => {
            close();
            pick(key);
          }}
        >
          {groups.map((group) => (
            <ListBoxSection key={group.title}>
              <ListBoxHeader>{group.title}</ListBoxHeader>
              {group.list.map((each) => (
                <PickItem
                  key={each.key}
                  id={each.key}
                  label={each.name}
                  icon={<AgentAvatar id={each.agentId} />}
                />
              ))}
            </ListBoxSection>
          ))}
          <ListBoxSeparator />
          <PickItem id={NEW_AGENT} label="Neuer Agent" icon={<RobotIcon />} />
        </PickList>
      )}
    </Picker>
  );
}

/** What was ordered: at which agent (`KeptAgent.key`), and its chat. */
type Ordered = (order: { to: string; agentId: string; chatId: string }) => void;

/** The field over the agents: open on „Neuer Auftrag“, gone once it is sent or left empty. */
export function AgentOrder({
  ordering,
  placeholder,
  onOrdered,
}: {
  ordering: Ordering;
  placeholder?: string;
  onOrdered: Ordered;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { open, setOpen } = ordering;
  return (
    <Fold open={open}>
      <div ref={box}>
        <OrderField
          ordering={ordering}
          {...(placeholder && { placeholder })}
          onOrdered={(order) => {
            setOpen(false);
            onOrdered(order);
          }}
          onEscape={() => {
            if (!box.current?.querySelector('[role=combobox]')?.textContent?.trim()) setOpen(false);
          }}
        />
      </div>
    </Fold>
  );
}

/** The order's field. A new agent opens once it is sent, else `onOrdered` says where it went. */
export function OrderField({
  ordering,
  placeholder = 'Was soll erledigt werden?',
  onOrdered,
  onEscape,
}: {
  ordering: Ordering;
  placeholder?: string;
  onOrdered: Ordered;
  onEscape: () => void;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const { hrefOf } = useOpenedAgent();
  const { to, fresh, area, draft } = ordering;
  const order = useOrderStandingAgent(ui.workspace.id);
  const make = useOrderCloudAgent(ui.workspace.id);
  const refused = (error: Error) => {
    ui.notify(error.message, 'danger');
    return false;
  };
  return (
    <AgentComposer
      key={draft}
      top
      autoFocus
      placeholder={placeholder}
      typeInto
      onEscape={onEscape}
      leading={<AgentPicker ordering={ordering} />}
      // An area's own draft – on „Entwürfe“ by its name, a click comes back here.
      keep={{
        key: draft,
        target: {
          kind: 'agent-new',
          workspaceId: ui.workspace.id,
          ...(area && { areaId: area.id, area: area.name }),
        },
      }}
      busy={order.isPending || make.isPending}
      workspaceId={ui.workspace.id}
      onSend={(text, attachments) => {
        if (fresh)
          return make.mutateAsync({ text, attachments }).then((agent) => {
            void navigate(hrefOf(agent.id));
            return true;
          }, refused);
        if (!to) return Promise.resolve(false);
        return order
          .mutateAsync({ place: 'own', agentId: to.agent?.id, text, attachments })
          .then(({ agent, chatId }) => {
            onOrdered({ to: to.key, agentId: agent.id, chatId });
            return true;
          }, refused);
      }}
    />
  );
}
