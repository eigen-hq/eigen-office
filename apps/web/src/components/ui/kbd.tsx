import { cn } from '@/lib/utils';
import { useKeyHints } from '@/lib/preferences/key-hints';
import { Keyboard as KbdPrimitive } from 'react-aria-components';

/**
 * A shortcut hint, e.g. "⌘F" in the search field. Nothing while the hints are turned off
 * (`/einstellungen` → Darstellung); where a word goes with it, its caller hides that too.
 */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  if (!useKeyHints()) return null;
  return (
    <KbdPrimitive
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3",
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

/** The return key (↵) as a glyph – the font's arrow sits too small and low next to ⌘. */
function ReturnKey() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="Enter"
      role="img"
    >
      <path d="M10 2.5v3.5a1.5 1.5 0 0 1-1.5 1.5H2.5M5 5 2.5 7.5 5 10" />
    </svg>
  );
}

export { Kbd, KbdGroup, ReturnKey };
