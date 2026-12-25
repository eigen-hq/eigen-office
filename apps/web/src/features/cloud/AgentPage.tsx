import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router';
import type { CloudAgentDetail } from '@slider/shared';
import { useCloudAgent } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ViewSearch } from '@/features/workspaces';
import {
  agentFiles,
  ChatFiles,
  MAIL_SUBJECT,
  PAGE_HEADER,
  ProfileButton,
  useChatView,
} from '@/features/chat';
import { AgentCallButton } from '@/features/calls';
import { isTextTarget } from '@/lib/dom';
import { overlayOpen } from '@/lib/overlays';
import { PAGE_COVERS } from '@/lib/page-covers';
import { cn } from '@/lib/utils';
import { AgentActions, AgentTitleInput } from './components/AgentActions';
import { AgentAvatar } from './components/AgentAvatar';
import { AgentChat } from './components/AgentChat';
import { agentName } from './lib/agents';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { LoadFailed } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { isNaming } from './hooks/useNewAgent';
import { useOpenedAgent } from './hooks/useOpenedAgent';
import { useGiveWayToPanel } from './lib/panel';
import { TabsEnd } from '@/components/tabs-end';
import { BarActions } from '@/components/bar-actions';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { TabSlide } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { UserAvatar } from '@/components/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { ChatCircleIcon, FoldersIcon, SparkleIcon, XIcon } from '@phosphor-icons/react';

/** What the list hands to the agent open beside it (`AgentsPage`). */
export interface AgentOutlet {
  split: boolean;
}

/** Who else has the agent open right now. */
function Here({ agent }: { agent: CloudAgentDetail }) {
  if (agent.here.length === 0) return null;
  const shown = agent.here.slice(0, 5);
  return (
    <ul aria-label="Gerade hier" className="mr-1 flex items-center -space-x-1.5">
      {shown.map((person) => (
        <li key={person.id} className="flex">
          <TooltipTrigger>
            <UserAvatar
              author={person}
              size="default"
              nativeTitle={false}
              className="ring-2 ring-background"
            />
            <Tooltip>{person.name}</Tooltip>
          </TooltipTrigger>
        </li>
      ))}
      {agent.here.length > shown.length && (
        <li className="pl-3 text-xs text-muted-foreground">+{agent.here.length - shown.length}</li>
      )}
    </ul>
  );
}

/** The open agent, as the page and the pane beside the list show it. */
function useAgentView() {
  const ui = useCloud();
  const navigate = useNavigate();
  const location = useLocation();
  const opened = useOpenedAgent();
  const agentId = opened.agentId ?? '';
  const found = useCloudAgent(ui.workspace.id, agentId, opened.orderId);
  const agent = found.data && {
    ...found.data,
    title: agentName(found.data, ui.home?.areas ?? [], ui.workspace.name),
  };
  const order =
    agent?.chats.find((each) => each.id === opened.orderId && each.id !== agent.id) ?? null;
  // The chat's search; another chat starts without one.
  const at = opened.chatId;
  const [searched, setSearched] = useState({ at, query: '' });
  const query = searched.at === at ? searched.query : '';
  const { view, href } = useChatView();
  // Just made (`useNewAgent`) or „Umbenennen“: its name typed where it stands.
  const [renaming, setRenaming] = useState(false);
  const made = isNaming(location.state);
  const name = order?.title ?? agent?.title ?? 'Agent';
  return {
    ui,
    found,
    agent,
    order,
    name,
    closeHref: opened.closeHref,
    naming:
      agent && agent.mine && (renaming || made) ? (
        <AgentTitleInput
          agent={agent}
          onDone={() => {
            setRenaming(false);
            // Back or a reload shows its name, not the field again.
            if (made) void navigate(location, { replace: true, state: null });
          }}
        />
      ) : null,
    tabs: agent && (
      <SegmentedControl
        label={`Ansichten von ${name}`}
        value={view === 'files' ? 'files' : 'chat'}
        onChange={(to) => {
          if (to !== view) void navigate(href(to));
        }}
        segments={[
          { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
          { value: 'files', label: 'Dateien', icon: FoldersIcon },
        ]}
      />
    ),
    /** Which of them shows (`TabSlide`). */
    tab: { of: `agent/${order?.id ?? agentId}`, at: [view === 'files' ? 1 : 0] },
    /** Its picture: a click opens its profile – what it does by itself, how it works, its desk. */
    mark: agent ? (
      <ProfileButton kind="agent" id={agent.id} name={agent.title} className="rounded-full">
        <AgentAvatar id={agent.id} size="default" />
      </ProfileButton>
    ) : (
      <SparkleIcon className="shrink-0 text-muted-foreground" />
    ),
    actions: agent && (
      <>
        <Here agent={agent} />
        <BarActions>
          <AgentCallButton agent={agent} />
          <TabsEnd>
            <AgentActions
              agent={agent}
              contextAt={null}
              onContextClose={() => {}}
              onRename={() => setRenaming(true)}
              onDeleted={() => void navigate(opened.closeHref, { replace: true })}
            />
          </TabsEnd>
        </BarActions>
      </>
    ),
    /** Beside the list in the row of the tabs (`fill`), as a page up in its head. */
    search: (fill: boolean) =>
      agent && (
        <ViewSearch
          label={view === 'files' ? 'Dateien durchsuchen' : 'Chat durchsuchen'}
          value={query}
          onChange={(next) => setSearched({ at, query: next })}
          fill={fill}
        />
      ),
    body: found.isPending ? (
      <Skeleton aria-hidden className="min-h-0 flex-1" />
    ) : !agent ? (
      <LoadFailed
        message={found.error?.message ?? 'Diesen Agenten gibt es nicht.'}
        onRetry={() => void found.refetch()}
      />
    ) : view === 'files' ? (
      <ChatFiles
        files={agentFiles(agent)}
        workspaceId={ui.workspace.id}
        search={query}
        notify={ui.notify}
      />
    ) : (
      <AgentChat
        key={order?.id ?? agent.id}
        agent={agent}
        chat={agent.chats.find((each) => each.id === (order?.id ?? agent.id)) ?? null}
        search={{ query, clear: () => setSearched({ at, query: '' }) }}
        camera
        // Its name is typed first.
        {...(made && { autoFocus: false })}
      />
    ),
  };
}

/**
 * Beside the list, in the right half as Post's open mail (the user, 2026-12-22): its picture and
 * name, what can be done with it and the close in the first row, its views under it. Esc closes it.
 */
function AgentPane() {
  const navigate = useNavigate();
  const giveWay = useGiveWayToPanel();
  const { name, mark, naming, actions, tabs, tab, search, body, closeHref } = useAgentView();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (overlayOpen() || isTextTarget(event.target)) return;
      event.preventDefault();
      void navigate(closeHref);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, closeHref]);
  return (
    <section aria-label={name} className="@container flex min-h-0 min-w-0 flex-1 flex-col gap-1">
      <header style={giveWay.style} className={cn(PAGE_HEADER, giveWay.className)}>
        {mark}
        <div className="flex min-w-0 flex-1">
          {naming ?? <h1 className={MAIL_SUBJECT}>{name}</h1>}
        </div>
        <div className="flex shrink-0 items-center">
          {actions}
          <Button
            aria-label="Schließen"
            title="Schließen (Esc)"
            size="icon"
            variant="ghost"
            onPress={() => void navigate(closeHref)}
          >
            <XIcon />
          </Button>
        </div>
      </header>
      <div
        style={giveWay.style}
        className={cn('flex min-w-0 shrink-0 items-center gap-2', giveWay.className)}
      >
        {tabs}
        <div className="flex min-w-0 flex-1 justify-end">{search(true)}</div>
      </div>
      <TabSlide tab={tab} fill className="gap-3">
        {body}
      </TabSlide>
    </section>
  );
}

/**
 * An agent's chat as a page, where the window is too narrow for the list beside it. Its head as a person's chat (`ChatPage`).
 */
function AgentFullPage() {
  const { ui, agent, order, name, mark, naming, actions, tabs, tab, search, body } = useAgentView();
  const { hrefOf } = useOpenedAgent();
  return (
    <CloudPage
      docTitle={name}
      title={naming ?? (agent ? name : ' ')}
      lead={mark}
      subtitle={tabs ?? undefined}
      cover={PAGE_COVERS.agents}
      actions={actions ?? undefined}
      crumbs={[
        { label: 'Agenten', to: routes.cloudAgents(ui.workspace.id) },
        ...(agent && order
          ? [{ label: agent.title, to: hrefOf(agent.id) }, { label: order.title }]
          : [{ label: name }]),
      ]}
      toolbar={search(false) || undefined}
      nodes={[]}
      tab={tab}
      fill
    >
      {() => (
        // Its own clicks and drags: text is picked here, no selection box is drawn.
        <div
          className={cn('flex min-h-0 flex-1 flex-col gap-3', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {body}
        </div>
      )}
    </CloudPage>
  );
}

/** One agent's chat, its first or an order's (`?auftrag=`): beside the list, else a page. */
export function Component() {
  const split = useOutletContext<AgentOutlet | undefined>()?.split ?? false;
  const { agentId } = useOpenedAgent();
  return split ? <AgentPane key={agentId} /> : <AgentFullPage key={agentId} />;
}
