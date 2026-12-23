import { describe, expect, it } from 'vitest';
import { phoneToInstallOn } from './install';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const PIXEL =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET = PIXEL.replace(' Mobile', '');
const IPAD =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

describe('phoneToInstallOn', () => {
  it('asks a phone’s browser to install, never the installed app, a tablet or a computer', () => {
    const open = (userAgent: string, standalone = false, secure = true) =>
      phoneToInstallOn({ userAgent, standalone, secure });
    expect(open(IPHONE)).toBe('iphone');
    expect(open(PIXEL)).toBe('android');
    // From the home screen, and in the native apps' web view.
    expect(open(IPHONE, true)).toBeNull();
    expect(open(PIXEL, true)).toBeNull();
    expect(open(`${IPHONE} EigenOffice/1.0`)).toBeNull();
    expect(open(`${PIXEL} EigenOffice/1.0`)).toBeNull();
    expect(open(ANDROID_TABLET)).toBeNull();
    expect(open(IPAD)).toBeNull();
    // Android installs nothing over plain http: no one is locked out there. An iPhone does.
    expect(open(PIXEL, false, false)).toBeNull();
    expect(open(IPHONE, false, false)).toBe('iphone');
  });
});
