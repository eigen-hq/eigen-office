import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { CloudArea } from '@slider/shared';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { useOrderCloudAgent } from '@/lib/api';
import { draftKeys, draftOf } from '@/lib/drafts';
import { routes } from '@/lib/routes';
import { useCloud } from '../hooks/useCloud';
import { AgentComposer } from './AgentComposer';
import { RobotIcon } from '@phosphor-icons/react';

/*
 * „Neuer Agent“ on „Agenten“ and in an area: the button in the row under the title, as „Neue
 * Aufgabe“, „Neue Notiz“ and „Neue Mail“, and the order's field it opens over the agents.
 */

/** An area with agents and a draft of its own – not the workspace's: that is the workspace's. */
const ownArea = (area: CloudArea | null) => (area && !area.root ? area : null);

/**
 * Whether the order's field stands open: with „Neuer Agent“, coming here from „Neu › Neuer Agent“
 * (`newAgent`, once, as „Aufgaben“'s `newTodo`), and while an order begun waits in it. `kept`: the
 * area whose draft it holds – on „Agenten“ none, the workspace's one.
 */
export function useAgentOrdering(kept: CloudArea | null) {
  const ui = useCloud();
  const area = ownArea(kept);
  const key = draftKeys.newAgent(ui.workspace.id, area?.id);
  const begun = () => draftOf(key).trim() !== '';
  const [open, setOpen] = useState(begun);
  // Another area on the same page: by its own draft.
  const [at, setAt] = useState(key);
  if (at !== key) {
    setAt(key);
    setOpen(begun());
  }
  const location = useLocation();
  const navigate = useNavigate();
  const arrival = (location.state as { newAgent?: boolean } | null)?.newAgent ? location.key : null;
  const [arrived, setArrived] = useState<string | null>(null);
  if (arrival && arrival !== arrived) {
    setArrived(arrival);
    setOpen(true);
  }
  useEffect(() => {
    if (!arrival) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [arrival]);
  return { key, area, open, setOpen };
}

type Ordering = ReturnType<typeof useAgentOrdering>;

export function NewAgentButton({ ordering }: { ordering: Ordering }) {
  return (
    <Button className="shrink-0" onPress={() => ordering.setOpen(true)}>
      <span className="max-sm:sr-only">Neuer Agent</span>
      <RobotIcon data-icon="inline-end" />
    </Button>
  );
}

/** The order's field: sent, the new agent opens; Esc closes it while nothing is written. */
export function AgentOrder({
  ordering,
  given,
  area,
  name,
}: {
  ordering: Ordering;
  /** The new agent is given to the place's people; else it is one's own. */
  given: boolean;
  /** The area it stands in; the workspace's or none: in no area. */
  area: CloudArea | null;
  /** The place, named in the field. */
  name?: string;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const order = useOrderCloudAgent(ui.workspace.id, ownArea(area)?.id ?? null, undefined, given);
  return (
    <Fold open={ordering.open}>
      <div ref={box}>
        <AgentComposer
          key={ordering.key}
          top
          placeholder={
            name ? `Was soll in „${name}“ erledigt werden?` : 'Was soll erledigt werden?'
          }
          typeInto
          onEscape={() => {
            if (!box.current?.querySelector('[role=combobox]')?.textContent?.trim())
              ordering.setOpen(false);
          }}
          // An area's own draft – on „Entwürfe“ by its name, a click comes back here.
          keep={{
            key: ordering.key,
            target: {
              kind: 'agent-new',
              workspaceId: ui.workspace.id,
              ...(ordering.area && { areaId: ordering.area.id, area: ordering.area.name }),
            },
          }}
          busy={order.isPending}
          workspaceId={ui.workspace.id}
          onSend={(text, attachments) =>
            order.mutateAsync({ text, attachments }).then(
              (agent) => {
                void navigate(routes.cloudAgent(ui.workspace.id, agent.id));
                return true;
              },
              (error: Error) => {
                ui.notify(error.message, 'danger');
                return false;
              },
            )
          }
        />
      </div>
    </Fold>
  );
}
