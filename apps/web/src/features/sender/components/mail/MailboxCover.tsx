import { useRef } from 'react';
import type { MailboxCover } from '@slider/shared';
import { IconPhoto, IconTrash } from '@tabler/icons-react';
import { ActionMenu } from '@/components/action-menu';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useMailboxCovers, useSetMailboxCover } from '@/lib/api';
import { useSender } from '../../hooks/useSender';
import type { MailViewState } from '../../hooks/useMailView';

/** The open mailbox's picture over the page's head – `null`: none, or „Alle“. */
export function useMailboxCover(view: MailViewState): MailboxCover | null {
  const ui = useSender();
  const covers = useMailboxCovers(ui.workspace.id).data;
  const id = view.all ? null : view.account?.id;
  return (id && covers?.[id]) || null;
}

/**
 * Right of the open mailbox's name: its picture over the page's head – one picked from one's
 * files, or deleted (the user, 2026-12-19). Not on „Alle“: each mailbox has its own.
 */
export function MailboxCoverButton({
  view,
  onCover = false,
}: {
  view: MailViewState;
  /** On the picture: small and with a ground of its own, as the head's other buttons there. */
  onCover?: boolean;
}) {
  const ui = useSender();
  const picker = useRef<HTMLInputElement>(null);
  const set = useSetMailboxCover(ui.workspace.id);
  const shown = useMailboxCover(view);
  const account = view.all ? null : view.account;
  if (!account) return null;
  const keep = (file: File | null) =>
    set.mutate(
      { accountId: account.id, file },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  return (
    <>
      <ActionMenu
        label="Hintergrundbild"
        triggerIcon={IconPhoto}
        triggerVariant={onCover ? 'secondary' : 'ghost'}
        triggerSize={onCover ? 'icon-sm' : 'icon'}
        actions={[
          {
            label: shown ? 'Anderes Bild wählen …' : 'Bild wählen …',
            icon: <IconPhoto />,
            onSelect: () => picker.current?.click(),
          },
          ...(shown
            ? [
                {
                  label: 'Löschen',
                  icon: <IconTrash />,
                  tone: 'danger' as const,
                  onSelect: () => keep(null),
                },
              ]
            : []),
        ]}
      />
      <FileTrigger ref={picker} accept={['image/*']} onFiles={([file]) => file && keep(file)} />
    </>
  );
}
