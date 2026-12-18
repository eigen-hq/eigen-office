import { PROVIDER_LABELS, STOCK_HOMES, stockLink, type ImageCredit } from '@slider/shared';
import { cn } from '@/lib/utils';

const linkClasses = 'underline decoration-fg-subtle/50 underline-offset-2 hover:text-fg';

/** „Foto von … auf Unsplash“ (or Pexels), both linked – shown wherever a stock photo is (their terms). */
export function PhotoCredit({
  credit,
  size = 'text-caption',
  className,
}: {
  credit: ImageCredit;
  /** Its font size: small, unless it stands beside a path (a page's cover). */
  size?: string;
  className?: string;
}) {
  const source = credit.source ?? 'unsplash';
  return (
    <p className={cn('truncate text-fg-subtle', size, className)}>
      Foto von{' '}
      <a
        href={stockLink(credit.profileUrl, source)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClasses}
      >
        {credit.name}
      </a>{' '}
      auf{' '}
      <a
        href={stockLink(STOCK_HOMES[source], source)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClasses}
      >
        {PROVIDER_LABELS[source]}
      </a>
    </p>
  );
}
