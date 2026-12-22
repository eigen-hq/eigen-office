import { useRef, useState, type ReactNode } from 'react';
import { ImageIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import type { MailboxCover } from '@slider/shared';
import type { MenuAction } from '@/components/action-menu';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useDayPart } from '@/hooks/use-day-part';
import { bannerUrl } from '@/lib/cover-banner';

/**
 * Banners of our own to pick (`scripts/cover-images.ts`, `cover-art.ts`): drawn from seeded code,
 * long as the head, in the light of the hour – morning to night, light and dark (`bannerUrl`).
 * First the posters – one colour, its grain, one long thing in the middle –, then the art styles;
 * none looks like a photograph (the user, 2026-12-22). Those no longer offered (Wolken, Berge,
 * Meer, Gräser, Aquarell, Regen, Seide, the fixed colourings) still show where one picked them.
 * Kept by name (`MailboxCover.preset`), not as an upload.
 */
const BANNERS: { preset: string; label: string; divider?: boolean }[] = [
  { preset: 'concorde-tag', label: 'Concorde' },
  { preset: 'zeppelin-tag', label: 'Zeppelin' },
  { preset: 'rakete-tag', label: 'Rakete' },
  { preset: 'saturn-tag', label: 'Saturn' },
  { preset: 'zug-tag', label: 'Schnellzug' },
  { preset: 'renner-tag', label: 'Rennwagen' },
  { preset: 'kreuzer-tag', label: 'Straßenkreuzer' },
  { preset: 'achter-tag', label: 'Ruderachter' },
  { preset: 'wal-tag', label: 'Blauwal' },
  { preset: 'dackel-tag', label: 'Dackel' },
  { preset: 'stift-tag', label: 'Bleistift' },
  { preset: 'bruecke-tag', label: 'Hängebrücke' },
  { preset: 'stern-tag', label: 'Sternenhimmel', divider: true },
  { preset: 'mohn-tag', label: 'Mohnfeld' },
  { preset: 'seerosen-tag', label: 'Seerosen' },
  { preset: 'welle-tag', label: 'Holzschnitt' },
  { preset: 'tusche-tag', label: 'Tusche' },
  { preset: 'papier-tag', label: 'Papierschnitt' },
  { preset: 'blatt-tag', label: 'Scherenschnitt' },
  { preset: 'glas-tag', label: 'Buntglas' },
  { preset: 'riso-tag', label: 'Risografie' },
  { preset: 'pixel-tag', label: 'Pixel' },
  { preset: 'bauhaus-tag', label: 'Bauhaus' },
  { preset: 'deco-tag', label: 'Art déco' },
  { preset: 'opart-tag', label: 'Op-Art' },
  { preset: 'marmor-tag', label: 'Marmor' },
  { preset: 'strom-tag', label: 'Strömung' },
];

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

/** What one picked: a banner of ours, a picture from one's files, or none. */
export type CoverPick = { preset: string } | { file: File } | null;

/**
 * „Bild“ for a head's one menu – a mailbox's (Post), an area's (the user, 2026-12-21): one of our
 * banners, one from one's files, or deleted; its items in a menu of their own, and the hidden
 * file picker. `shown`: a picture of its own was picked (then „Bild löschen“).
 */
export function useCoverActions(
  shown: boolean,
  pick: (choice: CoverPick) => void,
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
          ...BANNERS.map((banner) => ({
            label: banner.label,
            key: banner.preset,
            divider: banner.divider,
            icon: <BannerPreview preset={banner.preset} />,
            // Going through them by keys or pointer shows each over the head at once (the user,
            // 2026-12-20); leaving them, the picture one has.
            onFocusChange: (focused: boolean) =>
              setPreview((now) => (focused ? banner.preset : now === banner.preset ? null : now)),
            onSelect: () => pick({ preset: banner.preset }),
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
