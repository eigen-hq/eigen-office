import { lazy, Suspense } from 'react';
import { Sheet, SheetHeader, SheetTitle } from '@/components/ui/sheet';

// Its own chunk, as the page's (`/einstellungen`): the side bar stands on every page.
const PreferenceRows = lazy(() =>
  import('@/features/account/components/PreferenceRows').then((module) => ({
    default: module.PreferenceRows,
  })),
);

/** „Einstellungen“ beside the page one is on – what `/einstellungen` shows, in the side panel. */
export function PreferencesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetHeader>
        <SheetTitle>Einstellungen</SheetTitle>
      </SheetHeader>
      {/* `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height.
          No room over the first row: each is level with one of the side bar's. */}
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        <Suspense fallback={null}>
          <PreferenceRows />
        </Suspense>
      </div>
    </Sheet>
  );
}
