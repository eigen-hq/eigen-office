import { cn } from '@/lib/utils';
import { useCallPlaceRef, type CallPlaceName } from '../lib/places';

/** Room for the call in the page (`lib/places.ts`); without a call it takes none. */
export function CallPlace({
  name,
  className,
}: {
  name: Exclude<CallPlaceName, 'page'>;
  className?: string;
}) {
  return (
    <div
      ref={useCallPlaceRef(name)}
      className={cn('flex shrink-0 flex-col gap-1 empty:hidden', className)}
    />
  );
}

/** Over the page's content, as high as the window: a large call. Stands in a `relative` box. */
export function CallPagePlace() {
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      <div
        ref={useCallPlaceRef('page')}
        className="sticky top-2 flex h-[calc(100dvh-var(--app-header)-var(--app-foot)-16px)]"
      />
    </div>
  );
}
