import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as apiClient from '../api-client';
import { ApiError, unreachableError } from '../api-client';
import {
  maybeSent,
  sendUnsentAgain,
  startUnsent,
  takeBackUnsent,
  unsentChange,
  unsentKind,
  waitingUnsent,
} from './unsent';

vi.mock('../toast', () => ({ showToast: vi.fn() }));
vi.mock('../api-client', async (actual) => ({
  ...(await actual<typeof apiClient>()),
  currentAccount: () => 'ich',
}));

beforeEach(() => {
  vi.useFakeTimers();
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    key: (at: number) => [...kept.keys()][at] ?? null,
    get length() {
      return kept.size;
    },
  });
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what waits to be sent', () => {
  it('is taken back on the server too once it may be there, and goes with its refused file again', async () => {
    const client = new QueryClient();
    const letters = vi.fn<(id: string) => Promise<string>>();
    const letter = unsentKind<null, { id: string; files?: string[] }, string>({
      name: 'test-letter',
      scope: () => 'letters',
      idOf: ({ id }) => id,
      send: ({ id }) => letters(id),
      show: () => {},
      sent: () => {},
      refused: () => {},
      keepsRefused: true,
    });
    const write = (id: string, files?: string[]) =>
      startUnsent(client, letter, null, { id, files }).then(
        () => 'sent',
        (error: Error) => error.message,
      );
    const waits = () => waitingUnsent().map(({ id, refused }) => [id, refused ?? null]);

    // Its answer lost, the server may have it: asked there, and it waits on where that fails.
    letters.mockRejectedValue(unreachableError());
    void write('eins');
    await vi.advanceTimersByTimeAsync(10);
    expect(maybeSent('eins')).toBe(true);
    await expect(
      takeBackUnsent('eins', () => Promise.reject(unreachableError())),
    ).rejects.toThrow();
    expect(waits()).toEqual([['eins', null]]);
    // While it is being taken back there it is not sent once more.
    const tries = letters.mock.calls.length;
    let undone = (_: string) => {};
    const taking = takeBackUnsent('eins', () => new Promise<string>((done) => (undone = done)));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(letters).toHaveBeenCalledTimes(tries);
    undone('zurück');
    expect(await taking).toEqual({ there: 'zurück' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(letters).toHaveBeenCalledTimes(tries);
    expect(waits()).toEqual([]);
    // Never tried (no connection at all): from here alone.
    vi.stubGlobal('navigator', { onLine: false });
    void write('zwei');
    await vi.advanceTimersByTimeAsync(10);
    const undo = vi.fn();
    expect(await takeBackUnsent('zwei', undo)).toEqual({ there: null });
    expect(undo).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });

    // A file refused is kept, what names it says why; sent again, the file goes first.
    const sends: string[] = [];
    letters.mockImplementation(async (id) => {
      sends.push(id);
      return id;
    });
    let full = true;
    const settled: string[] = [];
    const file = unsentChange<null, { id: string }>({
      name: 'test-file',
      over: [],
      scope: () => 'files',
      idOf: ({ id }) => id,
      fileOf: ({ id }) => id,
      keepsRefused: true,
      send: async ({ id }) => {
        if (full) throw new ApiError(413, 'file_too_large', 'zu groß');
        sends.push(id);
      },
      show: () => {},
      settle: () => void settled.push('files'),
    });
    void startUnsent(client, file, null, { id: 'bild' }).catch(() => {});
    expect(
      await Promise.all([write('drei', ['bild']), vi.advanceTimersByTimeAsync(15_000)]),
    ).toEqual(['zu groß', expect.anything()]);
    expect(waits()).toEqual([
      ['bild', 'zu groß'],
      ['drei', 'zu groß'],
    ]);
    expect(sends).toEqual([]);
    full = false;
    sendUnsentAgain(client, 'drei');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sends).toEqual(['bild', 'drei']);
    expect(waits()).toEqual([]);
    expect(settled.length).toBeGreaterThan(0);
  });
});
