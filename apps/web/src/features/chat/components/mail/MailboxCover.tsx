import type { ReactNode } from 'react';
import type { MailboxCover } from '@slider/shared';
import type { MenuAction } from '@/components/action-menu';
import { useCoverActions } from '@/components/cover-actions';
import { useMailboxCovers, useSetMailboxCover } from '@/lib/api';
import { PAGE_COVERS } from '@/lib/page-covers';
import { useChat } from '../../hooks/useChat';
import type { MailViewState } from '../../hooks/useMailView';

/** Where one picked none: a broad band turning at the mark's right angle (`winkel`; the user, 2026-12-26). */
export const DEFAULT_COVER: MailboxCover = {
  url: '/covers/winkel-tag-mittag-hell.webp',
  dark: null,
  preset: 'winkel-tag',
};

/** The mailbox's own picture, if one was picked – `null`: none, or „Alle“. */
function useOwnCover(view: MailViewState): MailboxCover | null | undefined {
  const ui = useChat();
  const covers = useMailboxCovers(ui.workspace.id).data;
  if (!covers) return undefined;
  const id = view.all ? null : view.account?.id;
  return (id && covers[id]) || null;
}

/**
 * The open mailbox's picture over the page's head: its own, else the default banner – `null`
 * only while the pictures load (no default flashing before one's own); on „Alle“ the page's
 * (`PAGE_COVERS`).
 */
export function useMailboxCover(view: MailViewState): MailboxCover | null {
  const own = useOwnCover(view);
  if (view.all) return PAGE_COVERS.mail;
  return own === undefined ? null : (own ?? DEFAULT_COVER);
}

/** Only a picture one picked – none by default (Post's „Einstellungen“, the user, 2026-12-20). */
export function useOwnMailboxCover(view: MailViewState): MailboxCover | null {
  return useOwnCover(view) ?? null;
}

/**
 * The open mailbox's picture over the page's head – one of our banners, one from one's files, or
 * deleted (the user, 2026-12-20): „Bild“ for the page's one menu (`MailPage`), its items in a menu
 * of their own, and the hidden file picker. Not on „Alle“: each mailbox has its own.
 */
export function useMailboxCoverActions(view: MailViewState): {
  actions: MenuAction[];
  picker: ReactNode;
  /** The banner the menu's focus is on, shown over the head in its place till it moves on. */
  preview: MailboxCover | null;
} {
  const ui = useChat();
  const set = useSetMailboxCover(ui.workspace.id);
  const shown = useOwnCover(view);
  const account = view.all ? null : view.account;
  const cover = useCoverActions(!!shown, (choice) => {
    if (!account) return;
    set.mutate(
      {
        accountId: account.id,
        file: choice && 'file' in choice ? choice.file : null,
        ...(choice && 'preset' in choice && { preset: choice.preset }),
      },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  });
  if (!account) return { actions: [], picker: null, preview: null };
  return cover;
}
