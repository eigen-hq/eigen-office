import { useEffect, useState, type ComponentType } from 'react';
import { MenuPanel } from '@/components/menu-panel';
import { useCallVoice, useMailSync } from '@/lib/api';

// Its own chunk, as the page's (`/einstellungen`): the side bar stands on every page. Not `lazy`:
// that shows nothing at first even once fetched, and the panel slid in empty.
const load = () =>
  import('@/features/account/components/PreferenceTabs').then((module) => module.PreferenceTabs);

/** An answer still on its way – its first try only: a failing one keeps no panel waiting. */
const awaited = (answer: { isPending: boolean; failureCount: number }) =>
  answer.isPending && answer.failureCount === 0;

/**
 * „Einstellungen“ beside the page one is on – what `/einstellungen` shows, in the side panel. Its
 * code and answers are fetched as the side bar comes; opened before they are there, it slides in
 * once they are – never empty, its rows popping in after it (the user, 2026-12-22).
 */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [Tabs, setTabs] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (Tabs) return;
    let live = true;
    load().then(
      (loaded) => live && setTabs(() => loaded),
      (error: unknown) => {
        // Not there as one asks for it: the page's error, as of any chunk. Before that, asked again then.
        if (live && open)
          setTabs(() => {
            throw error;
          });
      },
    );
    return () => {
      live = false;
    };
  }, [Tabs, open]);
  const voice = useCallVoice(open);
  const sync = useMailSync(open);
  const ready = Tabs !== null && !awaited(voice) && !awaited(sync);
  // In once, it stays: an answer asked for anew does not take it away.
  const [shown, setShown] = useState(false);
  const show = open && (shown || ready);
  if (show !== shown) setShown(show);

  return (
    <MenuPanel open={show} loading={open && !show} onClose={onClose} title="Einstellungen">
      {Tabs && <Tabs />}
    </MenuPanel>
  );
}
