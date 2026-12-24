import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRowMenu } from './use-row-menu';

function Row() {
  const menu = useRowMenu();
  return (
    <div data-testid="list">
      <button {...menu.captureProps}>{menu.at ? 'Menü' : 'Zeile'}</button>
    </div>
  );
}

const finger = { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 50, clientY: 50 };

beforeEach(() => {
  vi.useFakeTimers();
  // happy-dom moves nothing: what `holdDown` starts, still.
  Element.prototype.animate = () =>
    ({ currentTime: 0, playbackRate: 1, cancel: () => {}, play: () => {} }) as unknown as Animation;
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

it('opens the menu of a row held still, never while or as the list scrolls', () => {
  const { getByRole, getByTestId } = render(<Row />);
  const row = getByRole('button');
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  // The list scrolls under the finger: the row need not hear of its `pointercancel`.
  fireEvent.pointerDown(row, finger);
  wait(300);
  fireEvent.scroll(getByTestId('list'));
  wait(1000);
  expect(row.textContent).toBe('Zeile');

  // The finger moves on.
  fireEvent.pointerDown(row, finger);
  fireEvent.pointerMove(document.body, { ...finger, clientY: 65 });
  wait(1000);
  expect(row.textContent).toBe('Zeile');

  // It stops a list gliding on: no menu, and let go it presses nothing.
  const clicked = vi.fn();
  row.addEventListener('click', clicked);
  fireEvent.scroll(getByTestId('list'));
  fireEvent.pointerDown(row, finger);
  wait(1000);
  fireEvent.pointerUp(row, finger);
  fireEvent.click(row);
  expect(row.textContent).toBe('Zeile');
  expect(clicked).not.toHaveBeenCalled();

  // Held still, in a list that stands.
  fireEvent.pointerDown(row, finger);
  wait(400);
  expect(row.textContent).toBe('Zeile');
  wait(200);
  expect(row.textContent).toBe('Menü');
});
