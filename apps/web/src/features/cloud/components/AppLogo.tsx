import { BRAND_NAME } from '@slider/shared';
import { APP_NAME } from '@/lib/app';
import { Logo, LogoMark } from '@/components/logo';

/**
 * A side bar's first row, as the console's (the user, 2026-12-16): Eigen's mark, „Eigen“, a stroke
 * and the app's name; folded the mark alone.
 */
export function SuiteLogo({ folded = false }: { folded?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3 text-foreground">
      <LogoMark width={16} />
      {!folded && (
        <>
          <span className="text-lg font-semibold tracking-tight">{BRAND_NAME}</span>
          <span className="border-l border-border pl-3 text-lg text-muted-foreground">
            {APP_NAME}
          </span>
        </>
      )}
    </span>
  );
}

/** The app's word mark: Eigen's mark beside its name – where a page has no side bar. */
export function AppLogo({ className }: { className?: string }) {
  return <Logo word={APP_NAME} className={className} />;
}
