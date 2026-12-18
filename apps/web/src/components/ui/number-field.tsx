import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { NumberField as NumberFieldPrimitive } from 'react-aria-components';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';
import {
  decimalsOf,
  steppedValue,
  useScrub,
  type NumberRange,
  type StepKeys,
} from '@/hooks/use-scrub';

/*
 * shadcn has no number field on React Aria: this is React Aria's NumberField in shadcn's
 * `input-group` (its Group and Input take the field's parts), with a handle in front to drag.
 */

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
 * Every number of the editor and its panels, React Aria's NumberField: typed, it is taken on
 * Enter or when the field is left (clamped to the range, on the step); ↑ ↓ step it (React Aria),
 * ⇧ ↑ ↓ ten steps and ⌥ ↑ ↓ a tenth; the wheel steps it while the pointer is over it, and its
 * handle in front is dragged sideways like Figma's (⇧ ten steps, ⌥ a tenth) – those two are ours
 * (`useScrub`), React Aria's wheel works only on the focused field. Each step goes out as it comes
 * (`onChange`): the caller coalesces them into one step, as for typing.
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
  const { min, max, step = 1 } = range;
  const fieldRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const places = decimalsOf(step);
  const formatOptions = useMemo(
    () => ({ useGrouping: false, maximumFractionDigits: places }),
    [places],
  );
  // Steps faster than the answer comes (a quick drag) go on from the last one, not the shown one.
  const current = useRef(value);
  useLayoutEffect(() => {
    current.current = value;
  }, [value]);
  const stepBy = (direction: 1 | -1, keys: StepKeys) => {
    const from = current.current;
    if (from === null) return;
    const next = steppedValue(from, direction, keys, range);
    current.current = next;
    if (next !== from) onChange(next);
  };
  const { dragging } = useScrub(fieldRef, handleRef, stepBy);
  return (
    <NumberFieldPrimitive
      data-slot="number-field"
      aria-label={label}
      value={value ?? NaN}
      // Emptied: nothing goes out, the field shows the number again.
      onChange={(next) => {
        if (Number.isNaN(next)) return;
        current.current = next;
        onChange(next);
      }}
      minValue={min}
      maxValue={max}
      step={step}
      formatOptions={formatOptions}
      isWheelDisabled
      className={cn('h-7 w-16 shrink-0', className)}
    >
      <InputGroup ref={fieldRef} className="h-full">
        <ScrubHandle ref={handleRef} label={label} dragging={dragging} />
        <InputGroupInput
          title={label}
          placeholder="–"
          onKeyDown={(event) => {
            // Plain ↑ ↓ are React Aria's; with ⇧ or ⌥ they are ours.
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            if (!event.shiftKey && !event.altKey) return;
            event.preventDefault();
            stepBy(event.key === 'ArrowUp' ? 1 : -1, event);
          }}
          className={cn('h-full px-0 text-right text-xs tabular-nums md:text-xs', !unit && 'pr-2')}
        />
        {unit && (
          <InputGroupAddon align="inline-end" className="pl-0.5 text-xs font-normal">
            {unit}
          </InputGroupAddon>
        )}
      </InputGroup>
    </NumberFieldPrimitive>
  );
}
