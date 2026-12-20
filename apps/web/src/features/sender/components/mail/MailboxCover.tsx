import { useRef, type ReactNode } from 'react';
import type { MailboxCover } from '@slider/shared';
import { IconPhoto, IconTrash, IconUpload } from '@tabler/icons-react';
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
 * Banners of our own to pick (`scripts/cover-images.ts`, drawn from seeded code after Tyler Hobbs'
 * flow fields and watercolour, and Monet's water lilies) – wide, calm at the top right.
 */
const BANNERS = [
  { file: 'strom-glut', label: 'Strömung rot' },
  { file: 'strom-wald', label: 'Strömung grün' },
  { file: 'strom-nacht', label: 'Strömung Nacht' },
  { file: 'aquarell-wald', label: 'Aquarell Wald' },
  { file: 'aquarell-pastell', label: 'Aquarell Rosé' },
  { file: 'aquarell-nacht', label: 'Aquarell Nacht' },
  { file: 'monet-ozean', label: 'Seerosen blau' },
  { file: 'monet-giverny', label: 'Seerosen Giverny' },
] as const;

/**
 * The open mailbox's picture over the page's head – one of our banners, one from one's files, or
 * deleted (the user, 2026-12-20): „Bild“ for the page's one menu (`MailPage`), its items in a menu
 * of their own, and the hidden file picker. Not on „Alle“: each mailbox has its own.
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
  // A banner goes the way of a picked file: fetched, then stored as the mailbox's own.
  const pick = async (name: string) => {
    const response = await fetch(`/covers/${name}.webp`).catch(() => null);
    if (!response?.ok) return ui.notify('Das Bild konnte nicht geladen werden.', 'danger');
    keep(new File([await response.blob()], `${name}.webp`, { type: 'image/webp' }));
  };
  return {
    actions: [
      {
        label: 'Bild',
        icon: <IconPhoto />,
        onSelect: () => undefined,
        submenu: [
          ...BANNERS.map((banner) => ({
            label: banner.label,
            key: banner.file,
            icon: (
              <img
                src={`/covers/${banner.file}.webp`}
                alt=""
                className="h-5 w-16 rounded-sm object-cover"
              />
            ),
            onSelect: () => void pick(banner.file),
          })),
          {
            label: 'Aus Dateien …',
            icon: <IconUpload />,
            divider: true,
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
      },
    ],
    picker: (
      <FileTrigger ref={input} accept={['image/*']} onFiles={([file]) => file && keep(file)} />
    ),
  };
}
