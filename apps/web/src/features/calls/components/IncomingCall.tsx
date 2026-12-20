import type { CallState } from '@slider/shared';
import { useCalls } from '../CallProvider';
import { callTitle } from '../lib/names';
import { NotesBadge } from './NotesBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { UserAvatar } from '@/components/user-avatar';
import { PhoneDisconnectIcon, PhoneIcon, VideoCameraIcon } from '@phosphor-icons/react';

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
          <UserAvatar author={call.startedBy} size="default" className="ring-2 ring-green-600" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {call.startedBy.name} ruft an
            </p>
            <p className="truncate text-xs text-muted-foreground">{where}</p>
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
            <PhoneDisconnectIcon data-icon="inline-start" />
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
              <PhoneIcon />
            </Button>
          )}
          <Button
            isDisabled={joining}
            onPress={() => void client.answer(call, { video: call.video })}
            className="flex-1"
          >
            {call.video ? (
              <VideoCameraIcon data-icon="inline-start" />
            ) : (
              <PhoneIcon data-icon="inline-start" />
            )}
            Annehmen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
