import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';

const PADDING = {
  sm: 'py-4',
  md: 'py-6',
  lg: 'py-16',
} as const;

interface LoadingStateProps {
  /** Fills the page (`<main>`), e.g. while the account or a page loads. */
  fullPage?: boolean;
  /** Full-page height: `full` (`min-h-full`, inside the app shell) or `screen` (`h-dvh`). */
  height?: 'full' | 'screen';
  /** Vertical room of the inline block. */
  padding?: keyof typeof PADDING;
}

/**
 * shadcn's spinner as it ships, centred while something loads. Only workspaces' settings still use
 * it; elsewhere `<Empty><Spinner /></Empty>` stands in the page directly.
 */
export function LoadingState({
  fullPage = false,
  height = 'full',
  padding = 'md',
}: LoadingStateProps) {
  if (fullPage) {
    return (
      <main
        className={cn(
          'flex items-center justify-center',
          height === 'screen' ? 'h-dvh' : 'min-h-full',
        )}
        aria-busy
      >
        <Spinner />
      </main>
    );
  }
  return (
    <div className={cn('flex justify-center', PADDING[padding])} aria-busy>
      <Spinner />
    </div>
  );
}
