import { lazy, Suspense } from 'react';
import { Sheet, SheetHeader, SheetTitle } from '@/components/ui/sheet';

// Its own chunk, as the page's (`/einstellungen`): the side bar stands on every page.
const PreferenceCards = lazy(() =>
  import('@/features/account/components/PreferenceCards').then((module) => ({
    default: module.PreferenceCards,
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
      {/* `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height. */}
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
        {/* Its own column: in the scrolling one the cards would shrink to the panel's height. */}
        <div className="flex flex-col gap-4">
          <Suspense fallback={null}>
            <PreferenceCards />
          </Suspense>
        </div>
      </div>
    </Sheet>
  );
}
