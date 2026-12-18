import type { SenderChannel } from '@slider/shared';
import { useCallsOrNull } from '../CallProvider';
import { NotesBadge } from './NotesBadge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { AvatarStack } from '@/components/user-avatar';

/**
 * In a conversation's header: „Anrufen“ and „Videoanruf“ – a direct conversation or a group rings
 * at its people, an area's channel opens a meeting its people join. While a call runs there:
 * who is in it and „Beitreten“; while one is in it oneself: „Im Anruf“ (the call grows).
 */
export function CallButtons({ channel }: { channel: Pick<SenderChannel, 'id' | 'canWrite'> }) {
  const calls = useCallsOrNull();
  if (!calls?.snap.me) return null;
  const { snap, client, setExpanded } = calls;
  const running = [...snap.calls.values()].find((call) => call.channelId === channel.id);
  const busy = snap.joining !== null;

  if (snap.active?.channelId === channel.id) {
    return (
      <Button variant="secondary" onPress={() => setExpanded(true)}>
        <Icon name="call" data-icon="inline-start" />
        Im Anruf
      </Button>
    );
  }
  if (running && running.peers.length > 0) {
    return (
      <div className="flex items-center gap-2">
        <NotesBadge call={running} />
        <AvatarStack authors={running.peers.map((peer) => peer.author)} max={3} size={24} />
        <Button isDisabled={busy} onPress={() => void client.join(channel.id, { video: false })}>
          <Icon name="call" data-icon="inline-start" />
          Beitreten
        </Button>
      </div>
    );
  }
  if (!channel.canWrite) return null;
  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Anrufen"
        isDisabled={busy}
        onPress={() => void client.join(channel.id, { video: false })}
        title="Anrufen"
        className="text-muted-foreground"
      >
        <Icon name="call" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Videoanruf"
        isDisabled={busy}
        onPress={() => void client.join(channel.id, { video: true })}
        title="Videoanruf"
        className="text-muted-foreground"
      >
        <Icon name="videocam" />
      </Button>
    </div>
  );
}

/**
 * In the AI's side panel's head: „Anrufen“ calls one's own agent of the workspace (named as it
 * names its AI) – as an agent's „Anrufen“. In a call already, the panel shows that call instead.
 */
export function OwnAgentCallButton({ workspaceId }: { workspaceId: string }) {
  const calls = useCallsOrNull();
  if (!calls?.snap.me || calls.snap.active) return null;
  const { snap, client } = calls;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Anrufen"
      isDisabled={snap.joining !== null}
      onPress={() => void client.callOwnAgent(workspaceId)}
      title="Anrufen"
      className="text-muted-foreground"
    >
      <Icon name="call" />
    </Button>
  );
}

/**
 * In an agent's header (its chat in Sender, its page in Cloud): „Anrufen“ – one talks to it, it
 * answers aloud; while one is in that call: „Im Anruf“. Who may write to it may call it.
 */
export function AgentCallButton({ agent }: { agent: { id: string; canWrite: boolean } }) {
  const calls = useCallsOrNull();
  if (!calls?.snap.me || !agent.canWrite) return null;
  const { snap, client, setExpanded } = calls;
  if (snap.active?.agentId === agent.id) {
    return (
      <Button variant="secondary" onPress={() => setExpanded(true)}>
        <Icon name="call" data-icon="inline-start" />
        Im Anruf
      </Button>
    );
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Anrufen"
      isDisabled={snap.joining !== null}
      onPress={() => void client.callAgent(agent.id)}
      title="Anrufen"
      className="text-muted-foreground"
    >
      <Icon name="call" />
    </Button>
  );
}
