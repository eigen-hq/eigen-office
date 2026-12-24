import type { ChatChannel } from '@slider/shared';
import { useCallsOrNull } from '../CallProvider';
import { NotesBadge } from './NotesBadge';
import { PageAction } from '@/components/page-action';
import { Button } from '@/components/ui/button';
import { AvatarStack } from '@/components/user-avatar';
import { useInBar } from '@/lib/path-end';
import { PhoneIcon } from '@phosphor-icons/react';

/**
 * „Anrufen“ – the one button for every call, with a person, a group, an area or an agent (the
 * user, 2026-12-22): it starts with sound, the camera goes on in the call.
 */
function StartCall({
  size = 'icon',
  isDisabled,
  onPress,
}: {
  size?: 'icon' | 'icon-sm';
  isDisabled: boolean;
  onPress: () => void;
}) {
  if (useInBar())
    return (
      <PageAction
        icon={<PhoneIcon />}
        label="Anrufen"
        word="Anrufen"
        isDisabled={isDisabled}
        onPress={onPress}
      />
    );
  return (
    <Button
      variant="ghost"
      size={size}
      aria-label="Anrufen"
      isDisabled={isDisabled}
      onPress={onPress}
      title="Anrufen"
    >
      <PhoneIcon />
    </Button>
  );
}

/**
 * In a conversation's header: „Anrufen“ – a direct conversation or a group rings at its people,
 * an area's channel opens a meeting its people join. While a call runs there: who is in it and
 * „Beitreten“; while one is in it oneself: „Im Anruf“ (the call grows).
 */
export function CallButtons({ channel }: { channel: Pick<ChatChannel, 'id' | 'canWrite'> }) {
  const calls = useCallsOrNull();
  const inBar = useInBar();
  if (!calls?.snap.me) return null;
  const { snap, client, setExpanded } = calls;
  const running = [...snap.calls.values()].find((call) => call.channelId === channel.id);
  const busy = snap.joining !== null;

  if (snap.active?.channelId === channel.id) {
    return inBar ? (
      <PageAction
        icon={<PhoneIcon />}
        label="Im Anruf"
        word="Im Anruf"
        on
        onPress={() => setExpanded(true)}
      />
    ) : (
      <Button variant="secondary" onPress={() => setExpanded(true)}>
        <PhoneIcon data-icon="inline-start" />
        Im Anruf
      </Button>
    );
  }
  if (running && running.peers.length > 0) {
    // Who is in it, its message says too.
    return inBar ? (
      <PageAction
        icon={<PhoneIcon />}
        label="Beitreten"
        word="Beitreten"
        on
        isDisabled={busy}
        onPress={() => void client.join(channel.id, { video: false })}
      />
    ) : (
      <div className="flex items-center gap-2">
        <NotesBadge call={running} />
        <AvatarStack authors={running.peers.map((peer) => peer.author)} max={3} />
        <Button isDisabled={busy} onPress={() => void client.join(channel.id, { video: false })}>
          <PhoneIcon data-icon="inline-start" />
          Beitreten
        </Button>
      </div>
    );
  }
  if (!channel.canWrite) return null;
  return (
    <StartCall isDisabled={busy} onPress={() => void client.join(channel.id, { video: false })} />
  );
}

/**
 * In an agent's header: „Anrufen“ – one talks to it, it
 * answers aloud; while one is in that call: „Im Anruf“. Who may write to it may call it.
 */
export function AgentCallButton({
  agent,
  size = 'icon',
}: {
  agent: { id: string; canWrite: boolean };
  /** In a list's row as small as its menu. */
  size?: 'icon' | 'icon-sm';
}) {
  const calls = useCallsOrNull();
  const inBar = useInBar();
  if (!calls?.snap.me || !agent.canWrite) return null;
  const { snap, client, setExpanded } = calls;
  if (snap.active?.agentId === agent.id) {
    return inBar ? (
      <PageAction
        icon={<PhoneIcon />}
        label="Im Anruf"
        word="Im Anruf"
        on
        onPress={() => setExpanded(true)}
      />
    ) : (
      <Button
        variant="secondary"
        size={size === 'icon-sm' ? 'sm' : 'default'}
        onPress={() => setExpanded(true)}
      >
        <PhoneIcon data-icon="inline-start" />
        Im Anruf
      </Button>
    );
  }
  return (
    <StartCall
      size={size}
      isDisabled={snap.joining !== null}
      onPress={() => void client.callAgent(agent.id)}
    />
  );
}
