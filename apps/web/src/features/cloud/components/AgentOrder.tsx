import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { ListBoxHeader, ListBoxSection, ListBoxSeparator } from '@/components/ui/list-box';
import { useCloudAgents, useOrderCloudAgent, useOrderStandingAgent } from '@/lib/api';
import { draftKeys, draftOf } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { canCreateDecks } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { agentPlaces, OWN_PLACE } from '../lib/agents';
import { ALL_SCOPE, OWN_SCOPE, WORKSPACE_SCOPE } from '../lib/scopes';
import { AgentAvatar } from './AgentAvatar';
import { AgentComposer } from './AgentComposer';
import { Picker, PickItem, PickList } from './todos/TodoList';
import { CaretDownIcon, ListPlusIcon, RobotIcon } from '@phosphor-icons/react';

/*
 * „Neuer Auftrag“ on „Agenten“ and in an area: the button in the row under the title, as „Neue
 * Aufgabe“ and „Neue Notiz“, and the field it opens over the agents, with whom it goes to in it. In
 * Sender's „Neu“ the field alone. A new agent only where one is picked („Neuer Agent“).
 */

/** Picked in place of a place: an agent of its own for this one thing. */
const NEW_AGENT = ':neu';

/**
 * Whether the order's field stands open – with „Neuer Auftrag“, and while an order begun waits in
 * it – and whom it goes to: the page's place's agent, unless another is picked.
 */
export function useAgentOrdering(scope: string) {
  const ui = useCloud();
  const agents = useCloudAgents(ui.workspace.id).data ?? [];
  const areas = ui.home?.areas ?? [];
  const places = agentPlaces(
    agents,
    ui.home,
    ui.workspace.name,
    canCreateDecks(ui.workspace.role),
  ).filter((place) => place.orders);
  const area = areas.find((each) => (scope === WORKSPACE_SCOPE ? each.root : each.id === scope));
  const home = scope === ALL_SCOPE || scope === OWN_SCOPE ? OWN_PLACE : (area?.id ?? scope);
  // Another place opened: its own agent again.
  const [picked, setPicked] = useState<{ scope: string; key: string } | null>(null);
  const key = picked?.scope === scope ? picked.key : home;
  const place = places.find((each) => each.key === key) ?? null;
  const fresh = key === NEW_AGENT;
  // The page's own area, for a new agent and the draft; the workspace's and one's own: none.
  const own = area && !area.root ? area : null;
  const draft = draftKeys.newAgent(ui.workspace.id, own?.id);
  const begun = () => draftOf(draft).trim() !== '';
  const [open, setOpen] = useState(begun);
  // Another place on the same page: by its own draft.
  const [at, setAt] = useState(draft);
  if (at !== draft) {
    setAt(draft);
    setOpen(begun());
  }
  return {
    scope,
    places,
    place,
    fresh,
    area: own,
    draft,
    open,
    setOpen,
    /** A new agent is given to the page's place's people, else one's own. */
    given: home !== OWN_PLACE,
    /** Whether something can be ordered from here at all. */
    can: places.some((each) => each.key === home),
    pick: (next: string) => setPicked({ scope, key: next }),
  };
}

type Ordering = ReturnType<typeof useAgentOrdering>;

export function NewOrderButton({ ordering }: { ordering: Ordering }) {
  return (
    <Button className="shrink-0" onPress={() => ordering.setOpen(true)}>
      <span className="max-sm:sr-only">Neuer Auftrag</span>
      <ListPlusIcon data-icon="inline-end" />
    </Button>
  );
}

/** Who the order goes to – grouped by who reads along. */
function AgentPicker({ ordering }: { ordering: Ordering }) {
  const { places, place, fresh, pick } = ordering;
  const own = places.filter((each) => each.standing === 'own');
  const groups = [
    // One's own, once shared, is read by others too: under the last.
    { title: 'Nur du liest mit', list: own.filter((each) => !each.agent?.shared) },
    {
      title: 'Alle im Bereich lesen mit',
      list: places.filter((each) => each.standing === 'area'),
    },
    {
      title: 'Alle im Workspace lesen mit',
      list: places.filter((each) => each.standing === 'workspace'),
    },
    { title: 'Andere lesen mit', list: own.filter((each) => each.agent?.shared) },
  ].filter((group) => group.list.length > 0);
  const name = fresh ? 'Neuer Agent' : (place?.name ?? '');
  return (
    <Picker
      wide
      fluid
      label={`Geht an: ${name}`}
      disabled={false}
      trigger={
        <>
          {fresh ? <RobotIcon /> : place && <AgentAvatar id={place.agentId} />}
          <span className="truncate">{name}</span>
          <CaretDownIcon data-icon="inline-end" />
        </>
      }
    >
      {(close) => (
        <PickList
          label="Agent"
          picked={[fresh ? NEW_AGENT : (place?.key ?? '')]}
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

/** What was ordered: at which place, and its chat. */
type Ordered = (order: { place: string; agentId: string; chatId: string }) => void;

/** The field over the agents: open on „Neuer Auftrag“, gone once it is sent or left empty. */
export function AgentOrder({ ordering, onOrdered }: { ordering: Ordering; onOrdered: Ordered }) {
  const box = useRef<HTMLDivElement>(null);
  const { open, setOpen } = ordering;
  return (
    <Fold open={open}>
      <div ref={box}>
        <OrderField
          ordering={ordering}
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
  onOrdered,
  onEscape,
}: {
  ordering: Ordering;
  onOrdered: Ordered;
  onEscape: () => void;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const { place, fresh, area, given, draft } = ordering;
  const order = useOrderStandingAgent(ui.workspace.id);
  const make = useOrderCloudAgent(ui.workspace.id, area?.id ?? null, undefined, given);
  const refused = (error: Error) => {
    ui.notify(error.message, 'danger');
    return false;
  };
  return (
    <AgentComposer
      key={draft}
      top
      autoFocus
      placeholder="Was soll erledigt werden?"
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
            void navigate(routes.cloudAgent(ui.workspace.id, agent.id));
            return true;
          }, refused);
        if (!place) return Promise.resolve(false);
        return order
          .mutateAsync({ place: place.at, agentId: place.agent?.id, text, attachments })
          .then(({ agent, chatId }) => {
            onOrdered({ place: place.key, agentId: agent.id, chatId });
            return true;
          }, refused);
      }}
    />
  );
}
