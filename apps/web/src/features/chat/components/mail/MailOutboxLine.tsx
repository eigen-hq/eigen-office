import { useEffect, useState } from 'react';
import type { MailMessage } from '@slider/shared';
import { isPendingMail, useMailWaits } from '@/lib/api';
import { whenItGoes } from '../../lib/mail-address';
import { InlineButton } from '@/components/ui/link';
import { ClockIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { said, t } from '@/lib/i18n';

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
 * 8 Sek. raus“, „Rückgängig“; still in this browser: „Wartet auf Verbindung“), on its way, or refused („Nicht gesendet: …“, „Erneut senden“,
 * „Bearbeiten“). Taken back, its words come back into the field.
 */
export function MailOutboxLine({
  message,
  onTakeBack,
  onSendAgain,
}: {
  message: MailMessage;
  onTakeBack: () => void;
  onSendAgain: () => void;
}) {
  const { outbox } = message;
  const now = useNow(outbox?.state === 'queued');
  const waits = useMailWaits(message);
  if (!outbox && !isPendingMail(message)) return null;
  if (outbox?.state === 'failed') {
    return (
      <p
        role="alert"
        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-destructive"
      >
        <WarningCircleIcon className="size-4 shrink-0" />
        <span className="min-w-0">
          {t('Nicht gesendet')}
          {outbox.error ? `: ${said(outbox.error)}` : ''}
        </span>
        <InlineButton onPress={onSendAgain}>{t('Erneut senden')}</InlineButton>
        <InlineButton onPress={onTakeBack}>{t('Bearbeiten')}</InlineButton>
      </p>
    );
  }
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      <ClockIcon className="size-4 shrink-0" />
      {!outbox && waits ? (
        <>
          <span>{t('Wartet auf Verbindung')}</span>
          <InlineButton onPress={onTakeBack}>{t('Rückgängig')}</InlineButton>
        </>
      ) : !outbox || outbox.state === 'sending' ? (
        <span>{t('Wird gesendet …')}</span>
      ) : (
        <>
          <span className="tabular-nums">
            {t('Im Postausgang, geht {{when}} raus', { when: whenItGoes(outbox.at, now) })}
          </span>
          <InlineButton onPress={onTakeBack}>{t('Rückgängig')}</InlineButton>
        </>
      )}
    </p>
  );
}
