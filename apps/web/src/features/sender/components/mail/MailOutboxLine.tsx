import { useEffect, useState } from 'react';
import type { MailOutbox } from '@slider/shared';
import { whenItGoes } from '../../lib/mail-address';
import { InlineButton } from '@/components/ui/link';
import { CircleExclamationPointIcon, ClockIcon } from 'lucide-react';

/** Now, anew each second while `on` – for a countdown. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [on]);
  return now;
}

/**
 * A mail written here that is not out yet, under its sender: waiting („Im Postausgang, geht in
 * 8 Sek. raus“, „Rückgängig“), on its way, or refused („Nicht gesendet: …“, „Erneut senden“,
 * „Bearbeiten“). Taken back, its words come back into the field.
 */
export function MailOutboxLine({
  outbox,
  onTakeBack,
  onSendAgain,
}: {
  outbox: MailOutbox;
  onTakeBack: () => void;
  onSendAgain: () => void;
}) {
  const now = useNow(outbox.state === 'queued');
  if (outbox.state === 'failed') {
    return (
      <p
        role="alert"
        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-destructive"
      >
        <CircleExclamationPointIcon className="size-4 shrink-0" />
        <span className="min-w-0">Nicht gesendet{outbox.error ? `: ${outbox.error}` : ''}</span>
        <InlineButton onPress={onSendAgain}>Erneut senden</InlineButton>
        <InlineButton onPress={onTakeBack}>Bearbeiten</InlineButton>
      </p>
    );
  }
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
      {outbox.state === 'sending' ? (
        <span>Wird gesendet …</span>
      ) : (
        <>
          <span className="tabular-nums">
            Im Postausgang, geht {whenItGoes(outbox.at, now)} raus
          </span>
          <InlineButton onPress={onTakeBack}>Rückgängig</InlineButton>
        </>
      )}
    </p>
  );
}
