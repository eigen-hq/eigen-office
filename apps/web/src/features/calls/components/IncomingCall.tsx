import type { CallState } from '@slider/shared';
import { useCalls } from '../CallProvider';
import { callTitle } from '../lib/names';
import { NotesBadge } from './NotesBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/icon';
import { UserAvatar } from '@/components/user-avatar';

/** A call that rings here: who calls, from where – „Ablehnen“ or „Annehmen“ (a video call with the camera on, or with sound only). */
export function IncomingCall({ call }: { call: CallState }) {
  const { snap, client } = useCalls();
  const joining = snap.joining === (call.channelId || call.id);
  const kind = call.video ? 'Videoanruf' : 'Anruf';
  const where = call.kind === 'direct' ? kind : `${kind} | ${callTitle(call, snap.me)}`;
  return (
    <Card
      role="region"
      aria-label={`${call.startedBy.name} ruft an`}
      aria-live="assertive"
      size="sm"
      className="pointer-events-auto"
    >
      <CardContent>
        <div className="flex items-center gap-3">
          <span className="relative grid shrink-0 place-items-center">
            <span className="absolute inset-0 rounded-[8px] ring-2 ring-success" aria-hidden />
            <UserAvatar author={call.startedBy} size={32} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-medium text-fg">{call.startedBy.name} ruft an</p>
            <p className="truncate text-xs text-fg-subtle">{where}</p>
          </div>
        </div>
        {call.notes && !!call.channelId && (
          <div className="mt-2 flex">
            <NotesBadge call={call} align="start" />
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <Button
            variant="destructive"
            isDisabled={joining}
            onPress={() => client.decline(call.id)}
            className="flex-1"
          >
            <Icon name="callEnd" data-icon="inline-start" />
            Ablehnen
          </Button>
          {call.video && (
            <Button
              variant="outline"
              size="icon"
              aria-label="Nur mit Ton annehmen"
              isDisabled={joining}
              onPress={() => void client.answer(call, { video: false })}
              title="Nur mit Ton annehmen"
            >
              <Icon name="call" />
            </Button>
          )}
          <Button
            isDisabled={joining}
            onPress={() => void client.answer(call, { video: call.video })}
            className="flex-1"
          >
            <Icon name={call.video ? 'videocam' : 'call'} data-icon="inline-start" />
            Annehmen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
