import type { ReactNode } from 'react';
import { useKeyHints } from '@/lib/preferences/key-hints';
import { Kbd as ShadcnKbd } from '@/components/ui/kbd';

/**
 * Keyboard shortcut hint, e.g. "⌘F" in the search field. Nothing while the hints are turned off
 * (`/einstellungen` → Darstellung); where a word goes with it, its caller hides that too.
 */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  if (!useKeyHints()) return null;
  // shadcn's kbd (`components/ui/kbd.tsx`, React Aria's `Keyboard`)
  return <ShadcnKbd className={className}>{children}</ShadcnKbd>;
}

/** The return key (↵) as a glyph – the font's arrow sits too small and low next to ⌘. */
export function ReturnKey() {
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
