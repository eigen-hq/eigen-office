import { lazy, Suspense } from 'react';
import { MenuPanel } from '@/components/menu-panel';

// Its own chunk, as the page's (`/einstellungen`): the side bar stands on every page.
const PreferenceTabs = lazy(() =>
  import('@/features/account/components/PreferenceTabs').then((module) => ({
    default: module.PreferenceTabs,
  })),
);

/** „Einstellungen“ beside the page one is on – what `/einstellungen` shows, in the side panel. */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <MenuPanel open={open} onClose={onClose} title="Einstellungen">
      <Suspense fallback={null}>
        <PreferenceTabs />
      </Suspense>
    </MenuPanel>
  );
}
