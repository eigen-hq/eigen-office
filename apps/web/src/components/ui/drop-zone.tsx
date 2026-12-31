import { composeRenderProps, DropZone as DropZonePrimitive } from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * Where files are dropped: React Aria's DropZone in shadcn's way – shadcn has none of its own (the
 * registry, 2026-12-31), so the box is its empty state's outline, over it its fields' focus look.
 */
function DropZone({ className, ...props }: React.ComponentProps<typeof DropZonePrimitive>) {
  return (
    <DropZonePrimitive
      data-slot="drop-zone"
      className={composeRenderProps(className, (className) =>
        cn(
          'flex min-w-0 flex-wrap content-center items-center justify-center gap-2 rounded-xl border border-dashed p-2 text-center text-sm text-balance text-muted-foreground transition-colors data-drop-target:border-ring data-drop-target:bg-muted data-focus-visible:border-ring data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
          className,
        ),
      )}
      {...props}
    />
  );
}

export { DropZone };
