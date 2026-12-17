import { useSyncExternalStore } from 'react';
import { createStoredStore } from '@/lib/storage';

/**
 * „Ansicht“ (picked in the list's row, `MailLinesPicker`): how tall a mail stands in the list, in
 * the page's rows (36px each, as a note's two): two – the sender, under it subject and words (the
 * „Kachelansicht“ of the other pages' switch); one – a table, sender, subject and words in
 * columns („Listenansicht“). Two unless chosen; three is gone (the user, 2026-12-17) – kept as
 * three, one gets two.
 */
export const MAIL_LINES = [1, 2] as const;
export type MailLines = (typeof MAIL_LINES)[number];

/**
 * „Bilder von außen“ in an open mail: asked for each mail (as it always was), or loaded at once –
 * through Slider's server either way, but loading tells the sender the mail was opened.
 */
export const MAIL_PICTURES = ['ask', 'always'] as const;
export type MailPictures = (typeof MAIL_PICTURES)[number];

/**
 * „Senden verzögern“: seconds a written mail waits in the outbox (on the server) before it really
 * goes – taken back meanwhile („Rückgängig“), it never does.
 */
export const MAIL_DELAYS = [0, 10, 30, 60, 300] as const;
export type MailDelay = (typeof MAIL_DELAYS)[number];

export interface MailListLook {
  lines: MailLines;
  pictures: MailPictures;
  delay: MailDelay;
}

const FALLBACK: MailListLook = { lines: 2, pictures: 'ask', delay: 10 };

const lookStore = createStoredStore<MailListLook>({
  key: 'slider.mail.list',
  parse: (value) => {
    const said = (value ?? {}) as Partial<Record<keyof MailListLook, unknown>>;
    return {
      // „Abstand“ and „Vorschau“ before it are gone: one starts on two lines.
      lines: MAIL_LINES.find((each) => each === said.lines) ?? FALLBACK.lines,
      pictures: MAIL_PICTURES.find((each) => each === said.pictures) ?? FALLBACK.pictures,
      delay: MAIL_DELAYS.find((each) => each === said.delay) ?? FALLBACK.delay,
    };
  },
  fallback: FALLBACK,
  // Settings open in another tab or window: the list follows at once.
  crossTab: true,
});

/**
 * How the mail list looks (Sender's and Cloud's, also beside an open mail) and whether a mail's
 * pictures from outside load at once: set in
 * `/einstellungen` › Mail, kept in this browser.
 */
export function useMailListLook() {
  const look = useSyncExternalStore(lookStore.subscribe, lookStore.getSnapshot);
  const update = (patch: Partial<MailListLook>) =>
    lookStore.set({ ...lookStore.getSnapshot(), ...patch });
  return [look, update] as const;
}
