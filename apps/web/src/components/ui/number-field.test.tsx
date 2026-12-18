import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { NumberField } from '@/components/ui/number-field';
import { steppedValue } from '@/hooks/use-scrub';

function Radius({ changes }: { changes: number[] }) {
  const [value, setValue] = useState(8);
  return (
    <NumberField
      label="Eckenradius"
      unit="pt"
      value={value}
      onChange={(next) => {
        changes.push(next);
        setValue(next);
      }}
      min={0}
      max={20}
      step={1}
    />
  );
}

describe('NumberField', () => {
  it('steps by typing, ↑ ↓, the wheel over it and its handle, like Figma', () => {
    const none = { shiftKey: false, altKey: false };
    const range = { min: 0, max: 20, step: 0.25 };
    expect(steppedValue(1, 1, none, range)).toBe(1.25);
    expect(steppedValue(1, 1, { shiftKey: true, altKey: false }, range)).toBe(3.5);
    expect(steppedValue(1, -1, { shiftKey: false, altKey: true }, range)).toBe(0.975);
    expect(steppedValue(19.5, 1, { shiftKey: true, altKey: false }, range)).toBe(20);

    const changes: number[] = [];
    const { container } = render(<Radius changes={changes} />);
    const input = screen.getByRole('textbox', { name: 'Eckenradius' }) as HTMLInputElement;
    // Typed: taken on Enter or when left, clamped to the range; emptied, nothing goes out.
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '12' } });
    expect(changes).toEqual([]);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(changes).toEqual([12]);
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.blur(input);
    expect(changes).toEqual([12, 20]);
    expect(input.value).toBe('20');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(changes).toEqual([12, 20]);
    expect(input.value).toBe('20');
    // ↑ ↓ are React Aria's, with ⇧ ten steps.
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(changes.at(-1)).toBe(19);
    fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true });
    expect(changes.at(-1)).toBe(9);
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
    expect(changes.at(-1)).toBe(19);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(changes.at(-1)).toBe(20);
    // The wheel over the field steps it (a notch of 50 px), and the panel under it does not scroll.
    const field = container.querySelector('[data-slot="input-group"]')!;
    const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    field.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(changes.slice(-2)).toEqual([19, 18]);
    // Its handle is in front of the number, dragged sideways.
    const handle = container.querySelector('[data-scrub-handle]');
    expect(handle?.nextElementSibling).toBe(input);
    expect(handle?.classList.contains('cursor-ew-resize')).toBe(true);
  });
});
