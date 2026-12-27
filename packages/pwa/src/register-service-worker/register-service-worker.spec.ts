// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register-service-worker';

/** The service workers of the browser: what the worker in control answers is chosen by the test. */
class FakeContainer extends EventTarget {
  controller: { postMessage: (data: { scripts: string[] }, ports: MessagePort[]) => void } | null = null;
  readonly update = vi.fn(async () => undefined);
  readonly register = vi.fn(async (_url: string, _options: object): Promise<{ update: () => Promise<undefined> }> => ({ update: this.update }));
  readonly asked = new Array<string[]>();

  /** Another worker takes over: `has` tells whether it knows the scripts of the page. */
  async takeOver(has: boolean): Promise<void> {
    this.controller = {
      postMessage: ({ scripts }, [port]) => {
        this.asked.push(scripts);
        port.postMessage(has);
      }
    };
    this.dispatchEvent(new Event('controllerchange'));
    await new Promise(done => setTimeout(done, 20));
  }
}

let container: FakeContainer;
const url = '/service-worker.js';

function addScript(src: string): void {
  const script = document.createElement('script');
  script.type = 'module';
  // Not loaded by the test
  script.setAttribute('src', src);
  Object.defineProperty(script, 'isConnected', { value: false });
  document.body.append(script);
}

beforeEach(() => {
  container = new FakeContainer();
  vi.stubGlobal('navigator', { serviceWorker: container });
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('registerServiceWorker', () => {
  it('registers the worker the build wrote, past the cache of the browser', () => {
    vi.stubGlobal('__PWA_SERVICE_WORKER__', '/app/service-worker.js');
    registerServiceWorker();
    expect(container.register).toHaveBeenCalledWith('/app/service-worker.js', { updateViaCache: 'none' });
  });

  it('waits for the page to load', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    registerServiceWorker({ url });
    expect(container.register).not.toHaveBeenCalled();
    dispatchEvent(new Event('load'));
    expect(container.register).toHaveBeenCalledOnce();
  });

  it('does nothing in development, nor where there are no service workers', async () => {
    const updates = registerServiceWorker();
    expect(container.register).not.toHaveBeenCalled();
    await updates.check();
    for (const navigator of [undefined, {}]) {
      vi.stubGlobal('navigator', navigator);
      expect(registerServiceWorker({ url }).available).toBe(false);
    }
  });

  it('goes on without a worker the browser refuses', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    container.register.mockRejectedValue(new Error('404'));
    registerServiceWorker({ url });
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
  });

  it('tells when a worker without the scripts of the page takes over, and loads the page only when asked', async () => {
    addScript('/assets/main.js');
    addScript('https://cdn.test/other.js');
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    const updates = registerServiceWorker({ url });
    const listener = vi.fn();
    const stopped = vi.fn();
    updates.subscribe(listener);
    updates.subscribe(stopped)();
    // The first one of the page
    await container.takeOver(true);
    expect(container.asked).toEqual([[new URL('/assets/main.js', location.href).href]]);
    updates.apply();
    expect([updates.available, reload.mock.calls.length]).toEqual([false, 0]);
    await container.takeOver(false);
    expect([updates.available, listener.mock.calls.length, stopped.mock.calls.length]).toEqual([true, 1, 0]);
    updates.apply();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('loads the document, which a router would take as a navigation of its own', async () => {
    class NavigateEvent {
      get canIntercept(): boolean {
        return true;
      }
    }

    vi.stubGlobal('NavigateEvent', NavigateEvent);
    const seen = new Array<boolean>();
    vi.spyOn(location, 'reload').mockImplementation(() => void seen.push(new NavigateEvent().canIntercept));
    const updates = registerServiceWorker({ url });
    await container.takeOver(true);
    await container.takeOver(true);
    updates.apply();
    expect([seen, new NavigateEvent().canIntercept]).toEqual([[false], true]);
  });

  it('takes a worker after another as a new version for a page with no script', async () => {
    const updates = registerServiceWorker({ url });
    await container.takeOver(true);
    expect(updates.available).toBe(false);
    await container.takeOver(true);
    expect(updates.available).toBe(true);
  });

  it('asks nothing when the worker leaves no other one', async () => {
    addScript('/assets/main.js');
    const updates = registerServiceWorker({ url });
    container.dispatchEvent(new Event('controllerchange'));
    expect(updates.available).toBe(false);
  });

  it('looks for a new version every hour, or when asked', async () => {
    vi.useFakeTimers();
    container.update.mockRejectedValueOnce(new Error('offline'));
    const updates = registerServiceWorker({ url });
    await vi.advanceTimersByTimeAsync(2 * 3_600_000);
    expect(container.update).toHaveBeenCalledTimes(2);
    await updates.check();
    expect(container.update).toHaveBeenCalledTimes(3);
  });

  it.each([0, -1])('looks for no version on its own when told so with %d', async checkEvery => {
    vi.useFakeTimers();
    registerServiceWorker({ url, checkEvery });
    await vi.advanceTimersByTimeAsync(2 * 3_600_000);
    expect(container.update).not.toHaveBeenCalled();
  });

  it.each([30 * 24 * 3_600_000, Infinity])('waits the longest a browser can when told to look every %d ms', async checkEvery => {
    vi.useFakeTimers();
    const timer = vi.spyOn(globalThis, 'setInterval');
    registerServiceWorker({ url, checkEvery });
    await vi.advanceTimersByTimeAsync(0);
    expect(timer.mock.calls.map(([, delay]) => delay)).toEqual([2 ** 31 - 1]);
  });
});
