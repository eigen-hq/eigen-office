import { cn } from '@/lib/utils';
import { Keyboard as KbdPrimitive } from 'react-aria-components';
import { useKeyHints } from '@/lib/preferences/key-hints';

function Kbd({
  className,
  always = false,
  ...props
}: React.ComponentProps<'kbd'> & {
  /** Ours: shown always (a legend in an open panel), not only while its control is hovered. */
  always?: boolean;
}) {
  // Ours: nothing while the hints are off (/einstellungen → Darstellung), else only while the
  // control it sits in is hovered (the user, 2026-12-18).
  if (!useKeyHints()) return null;
  return (
    <KbdPrimitive
      data-slot="kbd"
      className={cn(
        always ? 'inline-flex' : 'hidden in-data-hovered:inline-flex',
        "pointer-events-none h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <KbdPrimitive
      data-slot="kbd-group"
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
