import { useState } from 'react';
import {
  CLOUD_AGENT_TITLE_MAX,
  cloudAgentTitleSchema,
  type CloudAgentDetail,
} from '@slider/shared';
import { useCloudAgent, useRenameCloudAgent } from '@/lib/api';
import { AgentAvatar, AgentWays, type useAgentPicture } from '@/features/cloud';
import { closeOnFieldEscape } from '@/lib/dom';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { useOwnPictures } from '@/lib/people-pictures';
import { Button } from '@/components/ui/button';
import { PanelBody, PanelFact, PanelHead, PanelTitleInput } from '@/components/panel';
import { useChat } from '../hooks/useChat';
import { NotFound } from './NotFound';

/**
 * An agent's profile: its name and picture (its owner changes both where they stand), how it works
 * and what lies on its desk (`AgentWays`).
 */
export function AgentBody({
  agentId,
  picture,
  onClose,
}: {
  agentId: string;
  picture: ReturnType<typeof useAgentPicture>;
  onClose: () => void;
}) {
  const own = useOwnPictures()[agentId];
  const ui = useChat();
  const found = useCloudAgent(ui.workspace.id, agentId);
  const agent = found.data;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => closeOnFieldEscape(event, onClose)}
    >
      <PanelHead
        closeLabel="Profil schließen (Esc)"
        title={agent?.title ?? ''}
        typed={agent?.mine ? <AgentName agent={agent} /> : undefined}
        onClose={onClose}
      />
      {agent ? (
        <AgentWays agent={agent}>
          <PanelFact label="Bild" control>
            <AgentAvatar id={agent.id} size="sm" />
            {agent.mine && (
              <Button variant="ghost" onPress={() => picture.choose(agent.id)}>
                {own ? 'Ersetzen' : 'Hochladen'}
              </Button>
            )}
            {agent.mine && own && (
              <Button variant="ghost" onPress={() => picture.remove(agent.id)}>
                Löschen
              </Button>
            )}
          </PanelFact>
          <PanelFact label="Angelegt">
            <span title={formatDateTime(agent.createdAt)}>
              {formatRelativeTime(agent.createdAt)} | {agent.owner.name}
            </span>
          </PanelFact>
        </AgentWays>
      ) : (
        <PanelBody>
          {found.isError && <NotFound title="Agent nicht gefunden" message={found.error.message} />}
        </PanelBody>
      )}
    </div>
  );
}

/** Its name, typed in the panel's head: kept on leaving it, an empty one goes back. */
function AgentName({ agent }: { agent: CloudAgentDetail }) {
  const ui = useChat();
  const rename = useRenameCloudAgent(ui.workspace.id);
  const [title, setTitle] = useState(agent.title);
  // Changed elsewhere (its row, another tab): shown here as well.
  const [shown, setShown] = useState(agent.title);
  if (shown !== agent.title) {
    setShown(agent.title);
    setTitle(agent.title);
  }
  const keep = () => {
    const parsed = cloudAgentTitleSchema.safeParse({ title });
    if (!parsed.success || parsed.data.title === agent.title) return setTitle(agent.title);
    // `mutateAsync`: Esc closes the panel with it, a refusal is still said.
    rename
      .mutateAsync({ agentId: agent.id, title: parsed.data.title })
      .catch((error: Error) => ui.notify(error.message, 'danger'));
  };
  return (
    <PanelTitleInput
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
      maxLength={CLOUD_AGENT_TITLE_MAX}
      aria-label="Name des Agenten"
    />
  );
}
