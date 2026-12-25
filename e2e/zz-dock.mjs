import { chromium, devices } from '@playwright/test';
const out = '/private/tmp/claude-501/s/149849185406/scratchpad';
const base = 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];
const open = async (opts) => {
  const c = await browser.newContext(opts);
  await c.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base, { waitUntil: 'domcontentloaded' });
  await p.waitForURL(/\/w\//, { timeout: 15000 }).catch(() => {});
  return p;
};
const state = (p) => p.evaluate(() => {
  const seen = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0;
  const names = (sel) => [...document.querySelectorAll(sel)].filter(seen).map((b) => b.getAttribute('aria-label') || b.textContent.trim());
  return {
    folded: document.querySelector('[data-slot=bottom-nav]')?.hasAttribute('data-folded') ?? 'no bar',
    head: names('[data-cloud-page] .page-head button, [data-cloud-page] .page-head a').join(' ; '),
    row: names('[class*="group/path"] button, [class*="group/path"] a').join(' ; '),
    dock: names('[data-slot=bottom-nav-actions] > *').join(' ; '),
    search: names('[data-slot=bottom-nav-field] input').join(' ; '),
  };
});
const { defaultBrowserType, ...iphone } = devices['iPhone 14'];
const phone = await open(iphone);
const id = phone.url().match(/\/w\/([^/]+)/)?.[1];
const pages = process.argv.slice(2);
const look = async (phone, mine) => {
  for (const at of mine) {
    await phone.goto(`${base}/w/${id}/dateien/${at}`, { waitUntil: 'domcontentloaded' });
    await phone.waitForSelector('[data-slot=bottom-nav-place]');
    await phone.waitForTimeout(500);
    console.log(at, 'early', JSON.stringify(await state(phone)));
    await phone.screenshot({ path: `${out}/phone-${at}-early.png` });
    await phone.waitForTimeout(2500);
    console.log(at, 'late', JSON.stringify(await state(phone)));
    await phone.screenshot({ path: `${out}/phone-${at}-late.png` });
  }
};
const second = await open(iphone);
await Promise.all([look(phone, pages.filter((_, i) => i % 2 === 0)), look(second, pages.filter((_, i) => i % 2))]);
// Opened by hand: folds again by itself.
await phone.locator('[data-slot=bottom-nav-unfold]').click();
await phone.waitForTimeout(600);
console.log('unfold', JSON.stringify(await state(phone)));
await phone.waitForTimeout(2200);
console.log('after wait', JSON.stringify(await state(phone)));
for (const [name, width] of [['narrow', 500], ['desktop', 1280]]) {
  const p = await open({ viewport: { width, height: 800 } });
  await p.goto(`${base}/w/${id}/dateien/${pages[0]}`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4000);
  console.log(name, JSON.stringify(await state(p)));
  await p.screenshot({ path: `${out}/${name}.png` });
}
console.log('errors', errors);
await browser.close();
