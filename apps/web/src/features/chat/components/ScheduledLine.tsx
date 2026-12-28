import { useState } from 'react';
import type { ChatScheduled } from '@slider/shared';
import { whenPlanned } from '../lib/later';
import { markupPlain } from '../lib/markup';
import { useMinute } from '@/hooks/use-minute';
import { InlineButton } from '@/components/ui/link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ClockIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { said, t } from '@/lib/i18n';

/**
 * One's planned messages of a conversation, above its field („Später senden“) – seen by oneself
 * alone: when each goes and what it says, „Jetzt senden“, „Bearbeiten“ (back into the field),
 * „Löschen“. Refused when due: „Nicht gesendet: …“ with „Erneut senden“ (as `MailOutboxLine`).
 */
export function ScheduledLines({
  planned,
  onSendNow,
  onEdit,
  onDelete,
}: {
  planned: readonly ChatScheduled[];
  onSendNow: (one: ChatScheduled) => void;
  onEdit: (one: ChatScheduled) => void;
  onDelete: (one: ChatScheduled) => void;
}) {
  const now = useMinute();
  // „Löschen“ asks first, as a draft's: what was written is gone then.
  const [deleting, setDeleting] = useState<ChatScheduled | null>(null);
  if (planned.length === 0) return null;
  return (
    <>
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={t('Geplante Nachricht löschen?')}
          description={t('Sie wird nicht gesendet – was du geschrieben hast, ist dann weg.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onConfirm={() => {
            onDelete(deleting);
            setDeleting(null);
          }}
        />
      )}
      <ul
        aria-label={t('Geplante Nachrichten')}
        className="flex flex-col gap-0.5 rounded-lg bg-background px-1"
      >
        {planned.map((one) => {
          const what = markupPlain(one.text) || one.attachments.map((file) => file.name).join(', ');
          const failed = one.state === 'failed';
          // An agent's goes in its name, words only: sent again or deleted, not typed on.
          const own = !one.agent;
          return (
            <li
              key={one.id}
              role={failed ? 'alert' : undefined}
              className={
                failed
                  ? 'flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-destructive'
                  : 'flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground'
              }
            >
              <span className="flex max-w-full min-w-0 items-center gap-1">
                {failed ? (
                  <WarningCircleIcon className="shrink-0" />
                ) : (
                  <ClockIcon className="shrink-0 text-muted-foreground" />
                )}
                <span className="shrink-0 tabular-nums">
                  {failed
                    ? t('Nicht gesendet{{value}}', {
                        value: one.error ? `: ${said(one.error)}` : '',
                      })
                    : one.state === 'sending'
                      ? t('Wird gesendet …')
                      : `${one.agent ? t('{{title}} sendet', { title: one.agent.title }) : t('Geht')} ${whenPlanned(one.sendAt, now)}`}
                </span>
                <span className="max-w-80 min-w-0 truncate text-muted-foreground" title={what}>
                  {' | '}
                  {what}
                </span>
              </span>
              {one.state !== 'sending' && (
                <span className="flex shrink-0 items-center gap-3">
                  <InlineButton onPress={() => onSendNow(one)} className="shrink-0">
                    {failed ? t('Erneut senden') : t('Jetzt senden')}
                  </InlineButton>
                  {own && (
                    <InlineButton onPress={() => onEdit(one)} className="shrink-0">
                      {t('Bearbeiten')}
                    </InlineButton>
                  )}
                  <InlineButton onPress={() => setDeleting(one)} className="shrink-0">
                    {t('Löschen')}
                  </InlineButton>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
