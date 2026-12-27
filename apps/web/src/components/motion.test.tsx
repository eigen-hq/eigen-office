import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Fold } from './motion';

const pause = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

it('Aufklappen: closed while it still grows in, it says so once and lets its children go', async () => {
  // At once (before a frame gave it a height), midway, and long after it stood open.
  for (const wait of [0, 60, 900]) {
    const onClosed = vi.fn();
    const fold = (open: boolean) => (
      <StrictMode>
        <Fold open={open} appear onClosed={onClosed}>
          <p>Fertig</p>
        </Fold>
      </StrictMode>
    );
    const { rerender, unmount } = render(fold(true));
    if (wait) await pause(wait);
    expect(onClosed, `open, after ${wait} ms`).not.toHaveBeenCalled();
    rerender(fold(false));
    await waitFor(() => expect(onClosed, `closed after ${wait} ms`).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Fertig')).toBeNull());
    await pause(100);
    expect(onClosed).toHaveBeenCalledTimes(1);
    unmount();
  }
});
