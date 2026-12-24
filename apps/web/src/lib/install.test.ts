import { describe, expect, it } from 'vitest';
import { menuBehindDots, phoneToInstallOn } from './install';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const PIXEL =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const ANDROID_TABLET = PIXEL.replace(' Mobile', '');
const IPAD =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('phoneToInstallOn', () => {
  it('asks a phone’s browser to install, never the installed app, a tablet or a computer', () => {
    const phone = { maxTouchPoints: 5, screenSide: 402 };
    const tablet = { maxTouchPoints: 5, screenSide: 744 };
    const open = (userAgent: string, standalone = false, secure = true, device = phone) =>
      phoneToInstallOn({ userAgent, standalone, secure, ...device });
    expect(open(IPHONE)).toBe('iphone');
    expect(open(PIXEL)).toBe('android');
    // From the home screen, and in the native apps' web view.
    expect(open(IPHONE, true)).toBeNull();
    expect(open(PIXEL, true)).toBeNull();
    expect(open(`${IPHONE} EigenOffice/1.0`)).toBeNull();
    expect(open(`${PIXEL} EigenOffice/1.0`)).toBeNull();
    expect(open(ANDROID_TABLET, false, true, tablet)).toBeNull();
    expect(open(IPAD, false, true, tablet)).toBeNull();
    // A Mac says the same as an iPad, without a touch screen – however small its screen.
    expect(open(IPAD, false, true, { maxTouchPoints: 0, screenSide: 402 })).toBeNull();
    // „Desktop-Website anfordern“ is no way out.
    expect(open(IPAD)).toBe('iphone');
    expect(open(LINUX)).toBe('android');
    expect(open(IPAD, true)).toBeNull();
    // Android installs nothing over plain http: no one is locked out there. An iPhone does.
    expect(open(PIXEL, false, false)).toBeNull();
    expect(open(IPHONE, false, false)).toBe('iphone');
    // Its steps are those of the Safari it has.
    expect(menuBehindDots(IPHONE)).toBe(true);
    expect(menuBehindDots(IPHONE.replace('Version/26.0', 'Version/27.2'))).toBe(false);
    expect(menuBehindDots(IPHONE.replace('Version/26.0', 'CriOS/150.0'))).toBe(false);
  });
});
