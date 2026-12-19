import { PRODUCT_NAME } from '@slider/shared';
import { cn } from '@/lib/utils';

/**
 * Eigen's mark alone, `width` px wide (the word mark's is 22): three blocks, as on the website, in
 * the platform's console, at the top of a side bar (`SuiteLogo`) and before every app's name (Cloud
 * and Sender have no marks of their own), in the text's colour.
 */
export function LogoMark({ width = 24, className }: { width?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={width}
      height={width}
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <rect x="0" width="18" height="8" rx="1" />
      <path d="M0 11C0 10.4477 0.447715 10 1 10H17C17.5523 10 18 10.4477 18 11V17C18 17.5523 17.5523 18 17 18H1C0.447715 18 0 17.5523 0 17V11Z" />
      <path d="M32 31C32 31.5523 31.5523 32 31 32H9C8.44772 32 8 31.5523 8 31V25C8 24.4477 8.44772 24 9 24H23C23.5523 24 24 23.5523 24 23V9C24 8.44772 24.4477 8 25 8H31C31.5523 8 32 8.44772 32 9V31Z" />
    </svg>
  );
}

/**
 * A word mark: Eigen's mark beside a word – „Eigen Office“ where no one app is meant, else the app's
 * name (`AppLogo`: „Cloud“, „Sender“).
 */
export function Logo({
  word = PRODUCT_NAME,
  className,
  withText = true,
}: {
  /** The word beside the mark; the product's name by default. */
  word?: string;
  className?: string;
  withText?: boolean;
}) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-foreground', className)}>
      <LogoMark width={22} />
      {withText && <span className="text-lg font-semibold tracking-tight">{word}</span>}
    </span>
  );
}
