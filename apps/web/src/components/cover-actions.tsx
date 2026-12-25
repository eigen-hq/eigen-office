import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { ImageIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { COVER_BANNERS, type MailboxCover } from '@slider/shared';
import type { MenuAction } from '@/components/action-menu';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useDayPart } from '@/hooks/use-day-part';
import { bannerUrl } from '@/lib/cover-banner';

/**
 * A banner's small picture for the menu: the light one, the dark one by night. `onGone`: the menu
 * closed with it, which its item's focus does not tell (a right click's, by Esc).
 */
function BannerPreview({ preset, onGone }: { preset: string; onGone: () => void }) {
  const gone = useEffectEvent(onGone);
  useEffect(() => () => gone(), []);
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

/** What one picked: a banner of ours, a picture from one's files, or none. */
export type CoverPick = { preset: string } | { file: File } | null;

/**
 * „Bild“ for a head's one menu – a mailbox's (Post), an area's (the user, 2026-12-21): one of our
 * banners, one from one's files, or deleted; its items in a menu of their own, and the hidden
 * file picker. `shown`: a picture of its own was picked (then „Bild löschen“). `only`: these
 * pictures and no other, none from one's files, none deleted – the one worn ticked (the calendar's).
 */
export function useCoverActions(
  shown: boolean,
  pick: (choice: CoverPick) => void,
  only?: { banners: readonly { preset: string; label: string }[]; worn: string },
): {
  actions: MenuAction[];
  picker: ReactNode;
  /** The banner the menu's focus is on, shown over the head in its place till it moves on. */
  preview: MailboxCover | null;
} {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  return {
    actions: [
      {
        label: 'Bild',
        icon: <ImageIcon />,
        onSelect: () => undefined,
        submenu: [
          ...(only?.banners ?? COVER_BANNERS).map((banner) => ({
            label: banner.label,
            key: banner.preset,
            icon: (
              <BannerPreview
                preset={banner.preset}
                onGone={() => setPreview((now) => (now === banner.preset ? null : now))}
              />
            ),
            ...(only && { checked: banner.preset === only.worn }),
            // Going through them by keys or pointer shows each over the head at once (the user,
            // 2026-12-20); leaving them, the picture one has.
            onFocusChange: (focused: boolean) =>
              setPreview((now) => (focused ? banner.preset : now === banner.preset ? null : now)),
            onSelect: () => pick({ preset: banner.preset }),
          })),
          ...(only
            ? []
            : [
                {
                  label: 'Aus Dateien …',
                  icon: <UploadSimpleIcon />,
                  divider: true,
                  onSelect: () => input.current?.click(),
                },
              ]),
          ...(shown
            ? [
                {
                  label: 'Bild löschen',
                  icon: <TrashIcon />,
                  tone: 'danger' as const,
                  onSelect: () => pick(null),
                },
              ]
            : []),
        ],
      },
    ],
    picker: (
      <FileTrigger ref={input} accept={['image/*']} onFiles={([file]) => file && pick({ file })} />
    ),
    preview: preview
      ? { url: bannerUrl(preview, 'hell', 'mittag'), dark: null, preset: preview }
      : null,
  };
}
