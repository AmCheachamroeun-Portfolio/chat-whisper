import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const script = readFileSync(join(process.cwd(), 'public/offline.js'), 'utf8');

/** One browser tab. open() runs the offline page's script, as each load of it does. */
function tab({ onLine = false, storage = true } = {}) {
  const held = new Map<string, string>();
  const navigator = { onLine };
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<unknown>>();
  const reload = vi.fn();
  let listeners: (() => void)[] = [];
  const open = () => {
    listeners = [];
    vm.runInNewContext(script, {
      navigator,
      fetch,
      setTimeout,
      clearTimeout,
      Date,
      JSON,
      window: {
        location: { href: 'https://app.test/chats', reload },
        addEventListener: (type: string, listener: () => void) => { if (type === 'online') listeners.push(listener); },
      },
      sessionStorage: {
        getItem: (key: string) => { if (!storage) throw new Error('blocked'); return held.get(key) ?? null; },
        setItem: (key: string, value: string) => { if (!storage) throw new Error('blocked'); held.set(key, value); },
      },
    });
  };
  const reconnect = () => { navigator.onLine = true; for (const listener of listeners) listener(); };
  return { navigator, fetch, reload, open, reconnect };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('the offline page', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('does nothing while the device has no network', async () => {
    const page = tab();
    page.open();
    await pass(120_000);
    expect(page.fetch).not.toHaveBeenCalled();
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('waits for the server when the network returns before it is reachable', async () => {
    const page = tab();
    page.fetch.mockRejectedValueOnce(new Error('unreachable')).mockResolvedValue({});
    page.open();
    page.reconnect();
    await pass(500);
    expect(page.reload).not.toHaveBeenCalled();
    await pass(1000);
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(page.fetch).toHaveBeenLastCalledWith('https://app.test/chats', { method: 'HEAD', cache: 'no-store' });
  });

  it('gives up after a few tries and starts over at the next reconnection', async () => {
    const page = tab();
    page.fetch.mockRejectedValue(new Error('unreachable'));
    page.open();
    page.reconnect();
    await pass(120_000);
    expect(page.fetch).toHaveBeenCalledTimes(6);
    expect(page.reload).not.toHaveBeenCalled();
    page.fetch.mockResolvedValue({});
    page.reconnect();
    await pass(500);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload for ever when the screen keeps failing', async () => {
    const page = tab({ onLine: true });
    page.fetch.mockResolvedValue({});
    // Every reload lands on the offline page again.
    let loads = 0;
    do {
      loads += 1;
      page.open();
      await pass(16_000);
    } while (page.reload.mock.calls.length === loads && loads < 20);
    expect(page.reload).toHaveBeenCalledTimes(6);
  });

  it('leaves reloading to the person when it cannot keep count', async () => {
    const page = tab({ onLine: true, storage: false });
    page.fetch.mockResolvedValue({});
    page.open();
    await pass(120_000);
    expect(page.reload).not.toHaveBeenCalled();
  });
});
