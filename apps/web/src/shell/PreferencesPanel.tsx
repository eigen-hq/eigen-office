import { lazy, Suspense } from 'react';
import { MenuPanel } from '@/components/menu-panel';

// Its own chunk, as the page's (`/einstellungen`): the side bar stands on every page.
const PreferenceRows = lazy(() =>
  import('@/features/account/components/PreferenceRows').then((module) => ({
    default: module.PreferenceRows,
  })),
);

/** „Einstellungen“ beside the page one is on – what `/einstellungen` shows, in the side panel. */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <MenuPanel open={open} onClose={onClose} title="Einstellungen">
      {/* `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height.
          No room over the first row: each is level with one of the side bar's. */}
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        <Suspense fallback={null}>
          <PreferenceRows />
        </Suspense>
      </div>
    </MenuPanel>
  );
}
