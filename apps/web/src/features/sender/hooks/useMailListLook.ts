import { useSyncExternalStore } from 'react';
import { createStoredStore } from '@/lib/storage';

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

/**
 * A conversation's mails as it opens (Post's gear › „Verläufe aufgeklappt öffnen“, the user, 2026-12-21): every one open,
 * or only the one opened.
 */
export const MAIL_THREADS = ['open', 'latest'] as const;
export type MailThreads = (typeof MAIL_THREADS)[number];

interface MailListLook {
  pictures: MailPictures;
  delay: MailDelay;
  threads: MailThreads;
}

const FALLBACK: MailListLook = { pictures: 'ask', delay: 10, threads: 'open' };

const lookStore = createStoredStore<MailListLook>({
  key: 'slider.mail.list',
  parse: (value) => {
    const said = (value ?? {}) as Partial<Record<keyof MailListLook, unknown>>;
    return {
      pictures: MAIL_PICTURES.find((each) => each === said.pictures) ?? FALLBACK.pictures,
      delay: MAIL_DELAYS.find((each) => each === said.delay) ?? FALLBACK.delay,
      threads: MAIL_THREADS.find((each) => each === said.threads) ?? FALLBACK.threads,
    };
  },
  fallback: FALLBACK,
  // Settings open in another tab or window: the list follows at once.
  crossTab: true,
});

/**
 * Whether a mail's pictures from outside load at once and how long a written one waits: set in
 * `/einstellungen` › Mail, kept in this browser.
 */
export function useMailListLook() {
  const look = useSyncExternalStore(lookStore.subscribe, lookStore.getSnapshot);
  const update = (patch: Partial<MailListLook>) =>
    lookStore.set({ ...lookStore.getSnapshot(), ...patch });
  return [look, update] as const;
}
