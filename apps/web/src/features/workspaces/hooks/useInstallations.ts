import {
  installationOrigin,
  KEPT_INSTALLATIONS,
  keptInstallationsSchema,
  MAX_KEPT_INSTALLATIONS,
} from '@slider/shared';
import { useEffect } from 'react';
import { useKept, useMe } from '@/lib/api';

/*
 * „Installationen“ in the account menu: the other Eigen Offices one goes to – kept per account on
 * each installation (`/me/kept/installations`). Going from A to B hands A along (`?von-installation=`), and B
 * keeps it for whoever is signed in there: the way back is there without typing it. Only the
 * address is kept and shown – a name would be the other side's say.
 */

/** The address a switch came from, in the link to the other installation. */
const FROM = 'von-installation';
/** Kept for the tab until someone is signed in (the login may come first). */
const ARRIVED = 'eigen.installation-from';

/**
 * Taken from the address as the app loads – before the router sends a fresh tab elsewhere (a
 * workspace, the login) – and kept for the tab until someone is signed in.
 */
function takeArrival() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const from = url.searchParams.get(FROM);
  if (from === null) return;
  url.searchParams.delete(FROM);
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  const origin = installationOrigin(from);
  if (!origin || origin !== from || origin === window.location.origin) return;
  try {
    sessionStorage.setItem(ARRIVED, origin);
  } catch {
    // No storage: the way back is typed by hand.
  }
}
takeArrival();

const parse = (value: unknown) => keptInstallationsSchema.parse(value);
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const NONE: string[] = [];

export const installationHost = (origin: string) => new URL(origin).host;

export function useInstallations() {
  const [kept, setKept] = useKept(KEPT_INSTALLATIONS, 'eigen.installations', parse, NONE);
  const here = window.location.origin;
  const others = kept.filter((origin) => origin !== here);

  /**
   * Added at the top (the latest first) – settled once the server keeps it; `null`: no address
   * (a host without a dot is a typo, but on this machine).
   */
  const add = (text: string) => {
    const origin = installationOrigin(text);
    if (!origin) return null;
    const { hostname } = new URL(origin);
    if (!hostname.includes('.') && !LOCAL.has(hostname)) return null;
    if (origin === here) return Promise.resolve();
    return setKept((current) =>
      [origin, ...current.filter((each) => each !== origin)].slice(0, MAX_KEPT_INSTALLATIONS),
    );
  };
  const remove = (origin: string) =>
    setKept((current) => current.filter((each) => each !== origin));

  /**
   * To the other one – Cloud's app shows it in its window (its bridge), else this tab goes there.
   * Slider's app has its one server to sync with: its tabs hand the address to the browser.
   */
  const goTo = (origin: string) => {
    const bridge = window.cloudDesktop;
    if (bridge?.openInstallation) return void bridge.openInstallation(origin);
    window.location.assign(`${origin}/?${new URLSearchParams({ [FROM]: here }).toString()}`);
  };

  /**
   * „Workspace beitreten“: by its address or an invitation link (`/join/…`) – kept, then there,
   * on the link's own page so the invitation is taken (with this one handed along, as `goTo`).
   * Cloud's app opens the installation in its window. `false`: no address.
   */
  const join = (text: string) => {
    const kept = add(text);
    const origin = installationOrigin(text);
    if (!kept || !origin) return false;
    const typed = text.trim();
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    if (origin !== here) url.searchParams.set(FROM, here);
    // Only once it is kept here: leaving at once would cancel the write.
    void kept.then(() => {
      if (origin === here) return window.location.assign(url.pathname + url.search);
      const bridge = window.cloudDesktop;
      if (bridge?.openInstallation) return void bridge.openInstallation(origin);
      window.location.assign(url.toString());
    });
    return true;
  };

  return { others, add, remove, goTo, join };
}

/**
 * Come from another installation (`?von-installation=`, `takeArrival`): kept for whoever is signed in here,
 * once someone is. Mounted once, beside the router.
 */
export function useInstallationArrival() {
  const signedIn = !!useMe().data?.user;
  const [, setKept] = useKept(KEPT_INSTALLATIONS, 'eigen.installations', parse, NONE);
  useEffect(() => {
    if (!signedIn) return;
    let origin: string | null = null;
    try {
      origin = sessionStorage.getItem(ARRIVED);
      sessionStorage.removeItem(ARRIVED);
    } catch {
      return;
    }
    if (!origin || installationOrigin(origin) !== origin) return;
    setKept((current) =>
      current.includes(origin) ? current : [origin, ...current].slice(0, MAX_KEPT_INSTALLATIONS),
    );
    // Once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);
}
