import { useCloudAgent } from '@/lib/api';
import { AgentAvatar, AgentDesk, AgentWays, type useAgentPicture } from '@/features/cloud';
import { useOwnPictures } from '@/lib/people-pictures';
import { TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { PanelBody, PanelHead } from '@/components/panel';
import { useChat } from '../hooks/useChat';
import { NotFound } from './NotFound';

/** An agent: its picture (its owner changes it), then how it works on its own, how it works, its desk. */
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
    <>
      <PanelHead closeLabel="Profil schließen (Esc)" title={agent?.title ?? ''} onClose={onClose} />
      <PanelBody>
        {agent ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <AgentAvatar id={agent.id} size="default" />
              {agent.mine && (
                <Button variant="outline" onPress={() => picture.choose(agent.id)}>
                  <UploadSimpleIcon data-icon="inline-start" />
                  {own ? 'Ersetzen' : 'Hochladen'}
                </Button>
              )}
              {agent.mine && own && (
                <Button variant="ghost" onPress={() => picture.remove(agent.id)}>
                  <TrashIcon data-icon="inline-start" />
                  Löschen
                </Button>
              )}
            </div>
            <AgentWays agent={agent} />
            <AgentDesk agent={agent} workspaceId={ui.workspace.id} notify={ui.notify} />
          </>
        ) : found.isError ? (
          <NotFound title="Agent nicht gefunden" message={found.error.message} />
        ) : null}
      </PanelBody>
    </>
  );
}
