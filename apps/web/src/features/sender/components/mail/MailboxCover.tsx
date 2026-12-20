import { useRef, type ReactNode } from 'react';
import type { MailboxCover } from '@slider/shared';
import { IconPhoto, IconTrash } from '@tabler/icons-react';
import type { MenuAction } from '@/components/action-menu';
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
 * The open mailbox's picture over the page's head – one picked from one's files, or deleted (the
 * user, 2026-12-19): its items for the page's one menu (`MailPage`), and the hidden file picker
 * they open. Not on „Alle“: each mailbox has its own.
 */
export function useMailboxCoverActions(view: MailViewState): {
  actions: MenuAction[];
  picker: ReactNode;
} {
  const ui = useSender();
  const input = useRef<HTMLInputElement>(null);
  const set = useSetMailboxCover(ui.workspace.id);
  const shown = useMailboxCover(view);
  const account = view.all ? null : view.account;
  if (!account) return { actions: [], picker: null };
  const keep = (file: File | null) =>
    set.mutate(
      { accountId: account.id, file },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  return {
    actions: [
      {
        label: shown ? 'Anderes Bild wählen …' : 'Bild wählen …',
        icon: <IconPhoto />,
        onSelect: () => input.current?.click(),
      },
      ...(shown
        ? [
            {
              label: 'Bild löschen',
              icon: <IconTrash />,
              tone: 'danger' as const,
              onSelect: () => keep(null),
            },
          ]
        : []),
    ],
    picker: (
      <FileTrigger ref={input} accept={['image/*']} onFiles={([file]) => file && keep(file)} />
    ),
  };
}
