import { useRef } from 'react';
import { Input } from 'react-aria-components';
import { PAGE_ROW_INSET, rowMarkClass, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';

/**
 * The search over a column's rows, a row itself: typed where it stands, no field around it. Escape
 * clears it, then leaves it (`onLeave`, else the focus goes). Its words 8px from the magnifier, as a
 * place's in the side bar (the user, 2026-12-28): 4px of them are the mark's own room.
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
  return (
    <div className={cn('flex shrink-0 items-center gap-1', rowHeightClass, PAGE_ROW_INSET)}>
      <span className={rowMarkClass}>
        <MagnifyingGlassIcon />
      </span>
      <Input
        ref={ref}
        autoFocus={autoFocus}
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
