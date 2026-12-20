import { useRef, type ReactNode } from 'react';
import type { MailboxCover } from '@slider/shared';
import { ImageIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import type { MenuAction } from '@/components/action-menu';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useMailboxCovers, useSetMailboxCover } from '@/lib/api';
import { useDayPart } from '@/hooks/use-day-part';
import { bannerUrl } from '@/lib/cover-banner';
import { useSender } from '../../hooks/useSender';
import type { MailViewState } from '../../hooks/useMailView';

/** Where one picked none (and on „Alle“): the clouds of the hour (the user, 2026-12-20). */
export const DEFAULT_COVER: MailboxCover = {
  url: '/covers/wolken-tag-abend-hell.webp',
  dark: null,
  preset: 'wolken-tag',
};

/** The mailbox's own picture, if one was picked – `null`: none, or „Alle“. */
function useOwnCover(view: MailViewState): MailboxCover | null | undefined {
  const ui = useSender();
  const covers = useMailboxCovers(ui.workspace.id).data;
  if (!covers) return undefined;
  const id = view.all ? null : view.account?.id;
  return (id && covers[id]) || null;
}

/**
 * The open mailbox's picture over the page's head: its own, else the default banner – `null`
 * only while the pictures load (no default flashing before one's own).
 */
export function useMailboxCover(view: MailViewState): MailboxCover | null {
  const own = useOwnCover(view);
  return own === undefined ? null : (own ?? DEFAULT_COVER);
}

/** Only a picture one picked – none by default (Post's „Einstellungen“, the user, 2026-12-20). */
export function useOwnMailboxCover(view: MailViewState): MailboxCover | null {
  return useOwnCover(view) ?? null;
}

/**
 * Banners of our own to pick (`scripts/cover-images.ts`): ten motifs drawn from seeded code, two
 * colourings each, every one with a light and a dark picture the head crosses between with the
 * theme (the user, 2026-12-20); the clouds of the hour in each part of the day's light
 * (`bannerUrl`). Kept by name (`MailboxCover.preset`), not as an upload.
 */
const BANNERS = [
  { preset: 'wolken-tag', label: 'Wolken Tageszeit' },
  { preset: 'strom-glut', label: 'Strömung Glut' },
  { preset: 'strom-polar', label: 'Strömung Polar' },
  { preset: 'aquarell-wald', label: 'Aquarell Wald' },
  { preset: 'aquarell-abend', label: 'Aquarell Abend' },
  { preset: 'seerosen-giverny', label: 'Seerosen Giverny' },
  { preset: 'seerosen-ozean', label: 'Seerosen Blau' },
  { preset: 'seide-tinte', label: 'Seide Tinte' },
  { preset: 'seide-rose', label: 'Seide Rosé' },
  { preset: 'berge-abend', label: 'Berge Abend' },
  { preset: 'berge-ozean', label: 'Berge Blau' },
  { preset: 'meer-ozean', label: 'Meer Blau' },
  { preset: 'meer-glut', label: 'Meer Glut' },
  { preset: 'mohn-wald', label: 'Mohnfeld Sommer' },
  { preset: 'mohn-abend', label: 'Mohnfeld Abend' },
  { preset: 'wolken-abend', label: 'Wolken Abend' },
  { preset: 'wolken-polar', label: 'Wolken Polar' },
  { preset: 'graeser-wald', label: 'Gräser Wald' },
  { preset: 'graeser-giverny', label: 'Gräser Morgen' },
  { preset: 'kreise-ozean', label: 'Regen Blau' },
  { preset: 'kreise-tinte', label: 'Regen Tinte' },
] as const;

/** A banner's small picture for the menu: the light one, the dark one by night. */
function BannerPreview({ preset }: { preset: string }) {
  const part = useDayPart();
  const at = (mode: 'hell' | 'dunkel') => bannerUrl(preset, mode, part, true);
  return (
    <span className="relative h-5 w-16 shrink-0 overflow-hidden rounded-sm">
      <img
        src={at('hell')}
        alt=""
        className="absolute inset-0 size-full object-cover dark:hidden"
      />
      <img
        src={at('dunkel')}
        alt=""
        className="absolute inset-0 hidden size-full object-cover dark:block"
      />
    </span>
  );
}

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
  const shown = useOwnCover(view);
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
        label: 'Bild',
        icon: <ImageIcon />,
        onSelect: () => undefined,
        submenu: [
          ...BANNERS.map((banner) => ({
            label: banner.label,
            key: banner.preset,
            icon: <BannerPreview preset={banner.preset} />,
            onSelect: () =>
              set.mutate(
                { accountId: account.id, file: null, preset: banner.preset },
                { onError: (error) => ui.notify(error.message, 'danger') },
              ),
          })),
          {
            label: 'Aus Dateien …',
            icon: <UploadSimpleIcon />,
            divider: true,
            onSelect: () => input.current?.click(),
          },
          ...(shown
            ? [
                {
                  label: 'Bild löschen',
                  icon: <TrashIcon />,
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
