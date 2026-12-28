import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storeMotionMs } from '@/lib/preferences/motion-ms';
import { markedWords, useHeldMenu, useRowMenu, type MenuPlace } from './use-row-menu';

function Row() {
  const menu = useRowMenu();
  return (
    <div data-testid="list">
      <button {...menu.captureProps}>{menu.at ? 'Menü' : 'Zeile'}</button>
    </div>
  );
}

/** Words one can mark: marked, the browser's own menu stays. */
function Words() {
  const menu = useRowMenu({ unless: () => markedWords() !== null });
  return <p {...menu.props}>{menu.at ? 'Menü' : 'Ein paar Wörter'}</p>;
}

/** A page's ground, on it a row, a field and one of several picked. */
function Page({ shared }: { shared: (at: MenuPlace) => void }) {
  const ground = useRowMenu();
  const row = useRowMenu();
  const picked = useRowMenu({ instead: shared });
  return (
    <main {...ground.groundProps} data-open={ground.at ? 'ja' : 'nein'}>
      <button {...row.captureProps}>{row.at ? 'Menü' : 'Eine Zeile'}</button>
      <button {...picked.props}>{picked.at ? 'Menü' : 'Eine von mehreren'}</button>
      <input />
    </main>
  );
}

function Held({ at, onClose }: { at: MenuPlace; onClose: () => void }) {
  useHeldMenu(at, onClose);
  return null;
}

const finger = { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 50, clientY: 50 };

beforeEach(() => {
  vi.useFakeTimers();
  // happy-dom moves nothing: what `holdDown` starts, still.
  Element.prototype.animate = () =>
    ({ currentTime: 0, playbackRate: 1, cancel: () => {}, play: () => {} }) as unknown as Animation;
});
afterEach(() => {
  // What is held lets go, which moves too.
  cleanup();
  vi.useRealTimers();
  storeMotionMs(300);
  Reflect.deleteProperty(Element.prototype, 'animate');
});

/** The browser takes the finger for scrolling: its press ends, and what scrolls now is by it. */
function pan(row: HTMLElement) {
  const event = new PointerEvent('pointercancel', { ...finger, bubbles: true });
  Object.defineProperty(event, 'isTrusted', { value: true });
  row.dispatchEvent(event);
}

it('opens the menu of a row held still, never while or as a finger scrolls the list', () => {
  const { getByRole, getByTestId } = render(<Row />);
  const row = getByRole('button');
  const list = getByTestId('list');
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  // The finger moves on.
  fireEvent.pointerDown(row, finger);
  fireEvent.pointerMove(document.body, { ...finger, clientY: 65 });
  wait(1000);
  expect(row.textContent).toBe('Zeile');

  // The list scrolls under it.
  fireEvent.pointerDown(row, finger);
  wait(300);
  pan(row);
  wait(1000);
  expect(row.textContent).toBe('Zeile');

  // It stops the list gliding on: no menu, React Aria's press ends at once (held, it would pick the
  // row), and let go it presses nothing.
  const clicked = vi.fn();
  const ended = vi.fn();
  row.addEventListener('click', clicked);
  row.addEventListener('pointercancel', ended);
  fireEvent.scroll(list);
  fireEvent.touchEnd(row);
  fireEvent.scroll(list);
  fireEvent.pointerDown(row, finger);
  wait(1);
  expect(ended).toHaveBeenCalledOnce();
  wait(1000);
  fireEvent.pointerUp(row, finger);
  fireEvent.click(row);
  expect(row.textContent).toBe('Zeile');
  expect(clicked).not.toHaveBeenCalled();

  // Held still, though the app scrolls the list itself (messages while an agent writes).
  fireEvent.scroll(list);
  fireEvent.pointerDown(row, finger);
  wait(400);
  fireEvent.scroll(list);
  expect(row.textContent).toBe('Zeile');
  wait(200);
  expect(row.textContent).toBe('Menü');
  fireEvent.touchEnd(row);

  cleanup();
  // Held as by a right click: the innermost menu, the one of several picked, none in a field.
  const shared = vi.fn();
  const ways = {
    clicked: (part: HTMLElement) => void fireEvent.contextMenu(part),
    held: (part: HTMLElement) => {
      fireEvent.pointerDown(part, finger);
      act(() => void vi.advanceTimersByTime(1000));
      fireEvent.pointerUp(part, finger);
      fireEvent.touchEnd(part);
    },
  };
  for (const open of Object.values(ways)) {
    const { getByRole, getByText, unmount } = render(<Page shared={shared} />);
    const ground = getByRole('main');
    open(getByRole('textbox'));
    expect(ground.dataset.open).toBe('nein');
    const ended = vi.fn();
    getByText('Eine von mehreren').addEventListener('pointercancel', ended);
    open(getByText('Eine von mehreren'));
    expect(shared).toHaveBeenCalledOnce();
    // Held, a React Aria row's own press is over: let go, it would take the focus from the menu.
    expect(ended).toHaveBeenCalledTimes(open === ways.held ? 1 : 0);
    expect(getByText('Eine von mehreren')).toBeTruthy();
    open(getByText('Eine Zeile'));
    expect(getByText('Menü')).toBeTruthy();
    expect(ground.dataset.open).toBe('nein');
    open(ground);
    expect(ground.dataset.open).toBe('ja');
    shared.mockClear();
    unmount();
  }

  // Marked words keep the browser's own menu; the word Safari marks by the right click itself does not.
  const words = render(<Words />).getByText('Ein paar Wörter');
  const mark = () => window.getSelection()!.selectAllChildren(words);
  mark();
  fireEvent.pointerDown(words, { button: 2 });
  expect(fireEvent.contextMenu(words)).toBe(true);
  expect(words.textContent).toBe('Ein paar Wörter');
  window.getSelection()!.removeAllRanges();
  fireEvent.pointerDown(words, { button: 2 });
  mark();
  expect(fireEvent.contextMenu(words)).toBe(false);
  expect(words.textContent).toBe('Menü');
  expect(window.getSelection()!.isCollapsed).toBe(true);
});

it('holds one choice longer than the movements set, whatever long press comes before', () => {
  storeMotionMs(500);
  const vibrate = vi.fn();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { vibrate }));
  const row = render(<Row />).getByRole('button');
  const ended = vi.fn();
  row.addEventListener('pointercancel', ended);
  fireEvent.pointerDown(row, finger);
  act(() => void vi.advanceTimersByTime(500));
  // React Aria's press ends before it picks the row, Android's own opens nothing yet.
  expect(ended).toHaveBeenCalledOnce();
  fireEvent.contextMenu(row);
  act(() => void vi.advanceTimersByTime(249));
  expect(row.textContent).toBe('Zeile');
  expect(vibrate).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(1));
  expect(row.textContent).toBe('Menü');
  expect(vibrate).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();

  // Its menu open, the page behind takes a finger only to scroll; a tap closes, no row hears of it.
  const closed = vi.fn();
  const pressed = vi.fn();
  const at = { x: 0, y: 0, width: 100, height: 40, held: row };
  render(<Held at={at} onClose={closed} />);
  row.addEventListener('pointerdown', pressed);
  fireEvent.pointerDown(row, finger);
  fireEvent.pointerCancel(row, finger);
  fireEvent.pointerUp(row, finger);
  expect(closed).not.toHaveBeenCalled();
  fireEvent.pointerDown(row, finger);
  fireEvent.pointerUp(row, finger);
  expect(closed).toHaveBeenCalledOnce();
  expect(pressed).not.toHaveBeenCalled();
});
