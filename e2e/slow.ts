import type { Browser, CDPSession } from '@playwright/test';

/** `bun run e2e:slow`: the pages' own work this many times as slow, … */
const RATE = 6;
/** … and every answer of the server this much later (ms). */
const LATENCY = 200;

/**
 * Slows every page of the browser down – those of contexts a spec opens itself too. What goes on
 * before the page is ready – or loses something while the server is asked – shows here far more often
 * than on a fast machine beside its own server.
 */
export function slowed(browser: Browser): void {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await open(options);
    const sessions: CDPSession[] = [];
    let latency = LATENCY;
    context.on('page', (page) => {
      void (async () => {
        const session = await context.newCDPSession(page);
        sessions.push(session);
        await session.send('Emulation.setCPUThrottlingRate', { rate: RATE });
        if (!latency) return;
        await session.send('Network.enable');
        await session.send('Network.emulateNetworkConditions', {
          offline: false,
          latency,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
      })().catch(() => {}); // Closed by then.
    });
    // The browser keeps one state of the connection: a spec that cuts it has it to itself.
    const setOffline = context.setOffline.bind(context);
    context.setOffline = async (offline) => {
      latency = 0;
      await Promise.all(sessions.map((session) => session.send('Network.disable').catch(() => {})));
      await setOffline(offline);
    };
    return context;
  };
}
