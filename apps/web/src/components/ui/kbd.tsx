import { cn } from '@/lib/utils';
import { useKeyHints } from '@/lib/preferences/key-hints';
import { Keyboard as KbdPrimitive } from 'react-aria-components';

/**
 * A shortcut hint, e.g. "⌘F" in the search field. Shown only while the control it sits in is
 * hovered (React Aria's `data-hovered` on a button, a field's group, a row – the user,
 * 2026-12-18: „keyboard shortcut soll nur on hover angezeigt werden. also ganz allgemein“);
 * `always` for a legend in an open panel (the palette's foot). Nothing while the hints are
 * turned off (`/einstellungen` → Darstellung); where a word goes with it, its caller hides that too.
 */
function Kbd({
  className,
  always = false,
  ...props
}: React.ComponentProps<'kbd'> & { always?: boolean }) {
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
