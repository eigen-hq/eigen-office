import { cn } from '@/ui';
import type { LiveKind } from '@slider/shared/page';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';

/** A live block: what the place shows now (`PageHost.live`), picked whole by a click. */
export function LiveBlock({ live }: { live: LiveKind }) {
  const host = usePageHost();
  const { picked, pick } = useBlockPick();
  return (
    <div
      className={cn('page-live', picked && 'page-picked')}
      data-live={live}
      onClick={pick}
    >
      {host.live(live)}
    </div>
  );
}
