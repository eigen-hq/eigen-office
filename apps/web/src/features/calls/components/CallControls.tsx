import { useEffect, useState } from 'react';
import type { CallState } from '@slider/shared';
import { useMembers } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useCalls } from '../CallProvider';
import { movingPart } from '../lib/moving';
import { duration } from '../lib/names';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';
import {
  ArrowsOutIcon,
  ArrowSquareInIcon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
  PhoneDisconnectIcon,
  PictureInPictureIcon,
  ScreencastIcon,
  UserPlusIcon,
  VideoCameraIcon,
  VideoCameraSlashIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** How long one is in the call; ticks once a second while shown. */
export function CallClock() {
  const { snap } = useCalls();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {duration(now - (snap.active?.since ?? now))}
    </span>
  );
}

/** Lets the call float over everything, or puts it back into the page. */
export function FloatCall({ size = 'icon-xs' }: { size?: 'icon-xs' | 'icon' }) {
  const { float, dock } = useCalls();
  const label = dock ? t('Andocken') : t('Frei schweben lassen');
  return (
    <Button size={size} aria-label={label} onPress={dock ?? float} variant="ghost" title={label}>
      {dock ? <ArrowSquareInIcon /> : <PictureInPictureIcon />}
    </Button>
  );
}

/** Opens the call's own page. */
export function EnlargeCall({ size = 'icon-xs' }: { size?: 'icon-xs' | 'icon' }) {
  const { enlarge } = useCalls();
  return (
    <Button
      size={size}
      aria-label={t('Vergrößern')}
      onPress={enlarge}
      variant="ghost"
      title={t('Vergrößern')}
    >
      <ArrowsOutIcon />
    </Button>
  );
}

/**
 * The buttons of the call one is in: microphone, camera, screen, „Hinzufügen“, hang up. Under its
 * pictures where it stands small, else in the page's head at the end of its tabs (the user, 2026-12-31).
 */
export function CallControls({ add = true, className }: { add?: boolean; className?: string }) {
  const { snap, client } = useCalls();
  const call = snap.active && snap.calls.get(snap.active.callId);
  if (!call) return null;
  const { mic, camera, screen } = snap.local;
  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      <Button
        {...movingPart('mic')}
        size="icon"
        variant={mic ? 'outline' : 'destructive'}
        aria-label={mic ? t('Stummschalten') : t('Mikrofon an')}
        onPress={() => client.toggleMic()}
        title={mic ? t('Stummschalten') : t('Mikrofon an')}
      >
        {mic ? <MicrophoneIcon /> : <MicrophoneSlashIcon />}
      </Button>
      <Button
        {...movingPart('camera')}
        size="icon"
        variant={camera ? 'outline' : 'destructive'}
        aria-label={camera ? t('Kamera aus') : t('Kamera an')}
        onPress={() => void client.toggleCamera()}
        title={camera ? t('Kamera aus') : t('Kamera an')}
      >
        {camera ? <VideoCameraIcon /> : <VideoCameraSlashIcon />}
      </Button>
      <Button
        {...movingPart('share')}
        size="icon"
        variant={screen ? 'default' : 'outline'}
        aria-label={screen ? t('Teilen beenden') : t('Bildschirm teilen')}
        onPress={() => void client.toggleScreen()}
        title={screen ? t('Teilen beenden') : t('Bildschirm teilen')}
      >
        <ScreencastIcon />
      </Button>
      {add && <AddToCall call={call} me={snap.me} />}
      <Button
        {...movingPart('leave')}
        size="icon"
        variant="destructive"
        aria-label={t('Auflegen')}
        onPress={() => void client.leave()}
        title={t('Auflegen')}
      >
        <PhoneDisconnectIcon />
      </Button>
    </div>
  );
}

/** „Hinzufügen“: the workspace's members not in the call – the one picked is rung into it. */
function AddToCall({ call, me }: { call: CallState; me: string | null }) {
  const { client } = useCalls();
  const members = useMembers(call.workspaceId);
  const inCall = new Set(call.peers.map((peer) => peer.author.id));
  const actions: MenuAction[] = (members.data ?? [])
    .filter((member) => member.userId !== me && !inCall.has(member.userId))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((member) => {
      const ringing = call.ringing.includes(member.userId);
      return {
        label: member.name,
        key: member.userId,
        icon: (
          <UserAvatar
            author={{ name: member.name, color: member.color, type: 'owner' }}
            size="sm"
          />
        ),
        onSelect: () => void client.invite(member.userId),
        disabled: ringing,
        title: ringing ? t('Klingelt gerade') : undefined,
      };
    });
  if (actions.length === 0) return null;
  return (
    <div {...movingPart('add')} className="flex">
      <ActionMenu
        label={t('Hinzufügen')}
        triggerIcon={UserPlusIcon}
        triggerVariant="outline"
        triggerSize="icon"
        actions={actions}
      />
    </div>
  );
}
