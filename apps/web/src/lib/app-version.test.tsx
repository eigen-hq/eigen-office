import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  holdReload,
  reloadHeld,
  installAppUpdates,
  newerVersion,
  reloadIfQuiet,
  sawVersion,
} from './app-version';

describe('app-version', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('takes a new release over quietly – only away from the window, idle, with nothing to lose', () => {
    // A checkout names no release: nothing to take over.
    sawVersion(null);
    expect(newerVersion()).toBeNull();
    sawVersion('1.6.15');
    expect(newerVersion()).toBeNull();
    const reload = vi.fn();
    expect(reloadIfQuiet(reload)).toBe(false);

    // A Safari tab in the background gets the new colour scheme's icon the same way.
    let dark = false;
    vi.stubGlobal('matchMedia', () => ({ matches: dark }));
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    vi.useFakeTimers();
    const agent = vi.spyOn(navigator, 'userAgent', 'get');
    const safari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    agent.mockReturnValue(safari);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    installAppUpdates();
    vi.setSystemTime(Date.now() + 3 * 60_000);
    expect(reloadIfQuiet(reload)).toBe(false);
    dark = true;
    // Looked at, or a browser that takes a new icon at once: left alone.
    hidden.mockReturnValue(false);
    expect(reloadIfQuiet(reload)).toBe(false);
    hidden.mockReturnValue(true);
    agent.mockReturnValue(safari.replace('Version/26.0', 'Chrome/143.0.0.0'));
    expect(reloadIfQuiet(reload)).toBe(false);
    agent.mockReturnValue(safari);
    expect(reloadIfQuiet(reload)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    // Back to the scheme it loaded with; the release goes on from here.
    dark = false;
    reload.mockClear();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();

    sawVersion('1.6.16');
    expect(newerVersion()).toBe('1.6.16');

    // In front, or just used: it waits.
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    vi.useFakeTimers({ now: Date.now() + 3 * 60_000 });
    expect(reloadIfQuiet(reload)).toBe(false);
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    window.dispatchEvent(new Event('pointerdown'));
    expect(reloadIfQuiet(reload)).toBe(false);
    vi.setSystemTime(Date.now() + 3 * 60_000);

    // A call, text half typed, an edit on its way: it waits too.
    const release = holdReload();
    expect(reloadHeld()).toBe(true);
    expect(reloadIfQuiet(reload)).toBe(false);
    release();
    expect(reloadHeld()).toBe(false);
    document.body.innerHTML = '<textarea>Hallo</textarea>';
    expect(reloadIfQuiet(reload)).toBe(false);
    document.body.innerHTML = '';
    const guard = (event: Event) => event.preventDefault();
    window.addEventListener('beforeunload', guard);
    expect(reloadIfQuiet(reload)).toBe(false);
    window.removeEventListener('beforeunload', guard);
    expect(reload).not.toHaveBeenCalled();

    // Away, idle, nothing to lose: reloaded.
    expect(reloadIfQuiet(reload)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});
