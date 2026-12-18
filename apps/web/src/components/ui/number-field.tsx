import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';
import {
  decimalsOf,
  steppedValue,
  useScrub,
  type NumberRange,
  type StepKeys,
} from '@/hooks/use-scrub';

/**
 * The handle in front of a number: drag it sideways to change the number (`useScrub`) – two small
 * arrows pointing apart.
 */
function ScrubHandle({
  ref,
  label,
  dragging = false,
}: {
  ref: RefObject<HTMLSpanElement | null>;
  label: string;
  dragging?: boolean;
}) {
  return (
    <span
      ref={ref}
      aria-hidden
      title={`${label}: ziehen oder scrollen`}
      data-scrub-handle=""
      className={cn(
        'flex h-full shrink-0 cursor-ew-resize touch-none items-center justify-center pr-0.5 pl-1.5 text-xs text-muted-foreground select-none',
        dragging && 'text-foreground',
      )}
    >
      <svg viewBox="0 0 12 10" width={12} height={10} fill="currentColor">
        <path d="M0 5 L4 1.5 V8.5 Z M12 5 L8 1.5 V8.5 Z" />
      </svg>
    </span>
  );
}

/**
 * Every number of the editor and its panels: typed (taken at once once it is a number in range,
 * the field keeps what was typed till it is left), ↑ ↓ step it, the wheel steps it while the
 * pointer is over it, and its handle in front is dragged
 * sideways like Figma's (⇧ ten steps, ⌥ a tenth). Each change goes out as it comes (`onChange`):
 * the caller coalesces them into one step, as for typing. Drawn as shadcn's `input-group`; not
 * React Aria's NumberField, which takes a number only on Enter or blur.
 */
export function NumberField({
  value,
  onChange,
  label,
  unit,
  className,
  ...range
}: NumberRange & {
  /** `null`: several values (or none) – the field is empty. */
  value: number | null;
  onChange: (value: number) => void;
  /** Its name, read out (and the handle's tooltip). */
  label: string;
  /** After the number: „pt“, „%“, „°“. */
  unit?: string;
  className?: string;
}) {
  const { min, max } = range;
  const [draft, setDraft] = useState<string | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const places = decimalsOf(range.step ?? 1);
  const shown = value === null ? '' : String(Number(value.toFixed(places)));
  // Steps faster than the answer comes (a quick drag) go on from the last one, not the shown one.
  const current = useRef(value);
  useLayoutEffect(() => {
    current.current = value;
  }, [value]);
  const step = (direction: 1 | -1, keys: StepKeys) => {
    const from = current.current;
    if (from === null) return;
    setDraft(null);
    const next = steppedValue(from, direction, keys, range);
    current.current = next;
    if (next !== from) onChange(next);
  };
  const { dragging } = useScrub(fieldRef, handleRef, step);
  return (
    <InputGroup ref={fieldRef} role="presentation" className={cn('h-7 w-16 shrink-0', className)}>
      <ScrubHandle ref={handleRef} label={label} dragging={dragging} />
      <InputGroupInput
        aria-label={label}
        title={label}
        inputMode={places > 0 || min < 0 ? 'decimal' : 'numeric'}
        value={draft ?? shown}
        placeholder="–"
        onChange={(event) => {
          setDraft(event.target.value);
          const next = Number(event.target.value.replace(',', '.'));
          // As typed: empty or a lone minus sign kept until it is a number.
          if (!/\d/.test(event.target.value) || !Number.isFinite(next)) return;
          if (next >= min && next <= max) onChange(next);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          else if (event.key === 'Escape' && draft !== null) {
            event.stopPropagation();
            setDraft(null);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            step(event.key === 'ArrowUp' ? 1 : -1, event);
          }
        }}
        className={cn('h-full px-0 text-right text-xs tabular-nums md:text-xs', !unit && 'pr-2')}
      />
      {unit && (
        <InputGroupAddon align="inline-end" className="pl-0.5 text-xs font-normal">
          {unit}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
