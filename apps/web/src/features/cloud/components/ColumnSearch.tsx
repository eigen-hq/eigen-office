import { useEffect, useRef } from 'react';
import { Input } from 'react-aria-components';
import { PAGE_ROW_INSET, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';

/**
 * The search over a column's rows, a row itself: typed where it stands, no field around it. Escape
 * clears it, then leaves it (`onLeave`, else the focus goes).
 */
export function ColumnSearch({
  value,
  onChange,
  label,
  placeholder,
  autoFocus = false,
  onLeave,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  /** Focused as it comes. */
  autoFocus?: boolean;
  onLeave?: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes
  }, []);
  return (
    <div className={cn('flex shrink-0 items-center gap-3', rowHeightClass, PAGE_ROW_INSET)}>
      <span className={rowMarkClass}>
        <MagnifyingGlassIcon />
      </span>
      <Input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          if (value) onChange('');
          else if (onLeave) onLeave();
          else ref.current?.blur();
        }}
        placeholder={placeholder}
        aria-label={label}
        className="min-w-0 flex-1 truncate bg-transparent text-sm leading-8 outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}
