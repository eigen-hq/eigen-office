import { cn } from '@/lib/utils';
import { useCallPlaceRef, type CallPlaceName } from '../lib/places';

/** Room for the call in the page (`lib/places.ts`); without a call it takes none. */
export function CallPlace({
  name,
  className,
}: {
  name: Exclude<CallPlaceName, 'page' | 'head'>;
  className?: string;
}) {
  return (
    <div
      ref={useCallPlaceRef(name)}
      className={cn('flex shrink-0 flex-col gap-1 empty:hidden', className)}
    />
  );
}

/** In the head of the call's own conversation, in the room it is given there (`CloudPage`). */
export function CallHeadPlace({ className }: { className?: string }) {
  return <div ref={useCallPlaceRef('head')} className={cn('flex flex-col', className)} />;
}

/** On the call's own page (`CallPage`), all the room it has. */
export function CallPagePlace() {
  return <div ref={useCallPlaceRef('page')} className="flex min-h-0 min-w-0 flex-1" />;
}
