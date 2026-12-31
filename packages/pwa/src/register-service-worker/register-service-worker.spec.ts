// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageVersion } from '../types/page-version.type';
import { registerServiceWorker } from './register-service-worker';

/** A worker being installed. */
class FakeWorker extends EventTarget {
  readonly scriptURL = `http://localhost${url}`;
  state = 'installing';

  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

/** The registration of the worker, which finds versions when the test says so. */
class FakeRegistration extends EventTarget {
  active: object | null = {};
  waiting: object | null = null;
  installing: FakeWorker | null = null;
  readonly update = vi.fn(async () => undefined);

  find(): FakeWorker {
    this.installing = new FakeWorker();
    this.dispatchEvent(new Event('updatefound'));
    return this.installing;
  }
}

/** The service workers of the browser: what the worker in control answers is chosen by the test. */
class FakeContainer extends EventTarget {
  controller: { postMessage: (data: { scripts: string[] }, ports: MessagePort[]) => void } | null = null;
  readonly registration = new FakeRegistration();
  /** Never, without a worker of an earlier visit. */
  ready = new Promise<FakeRegistration>(() => undefined);
  readonly update = this.registration.update;
  readonly register = vi.fn(async (_url: string, _options: object): Promise<FakeRegistration> => this.registration);
  readonly asked = new Array<string[]>();

  /** A worker is in control, which gives the answer to the pages. */
  control(answer: PageVersion): void {
    this.controller = {
      postMessage: ({ scripts }, [port]) => {
        this.asked.push(scripts);
        port.postMessage(answer);
      }
    };
  }

  /** Another worker takes over. */
  async takeOver(answer: PageVersion): Promise<void> {
    this.control(answer);
    this.dispatchEvent(new Event('controllerchange'));
    await answered();
  }
}

/** Waits for the answer of a worker. */
const answered = () => new Promise(done => setTimeout(done, 20));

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

  it('registers the worker through its policy of Trusted Types', async () => {
    vi.resetModules();
    vi.stubGlobal('trustedTypes', { createPolicy: (name: string) => ({ createScriptURL: (text: string) => ({ name, text }) }) });
    (await import('./register-service-worker')).registerServiceWorker({ url });
    expect(container.register).toHaveBeenCalledWith({ name: 'xaendar#service-worker', text: url }, { updateViaCache: 'none' });
  });

  it('waits for the page to load', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    registerServiceWorker({ url });
    expect(container.register).not.toHaveBeenCalled();
    dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(container.register).toHaveBeenCalledOnce());
  });

  it('does nothing in development, nor where there are no service workers', async () => {
    const updates = registerServiceWorker();
    expect(container.register).not.toHaveBeenCalled();
    expect(await updates.check()).toBe(false);
    for (const navigator of [undefined, {}]) {
      vi.stubGlobal('navigator', navigator);
      expect(registerServiceWorker({ url }).available).toBe(false);
    }
  });

  it('goes on without a worker the browser refuses', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    container.register.mockRejectedValue(new Error('404'));
    const updates = registerServiceWorker({ url });
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    // The URL is no part of the format, where a `%c` of its own would hide the error
    expect(warn.mock.calls[0].slice(1)).toEqual([url, new Error('404')]);
    await expect(updates.check()).rejects.toThrow('404');
  });

  it('warns about a version which could not be installed, the first one included', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { registration } = container;
    const first = registration.installing = new FakeWorker();
    registerServiceWorker({ url });
    await vi.waitFor(() => expect(container.register).toHaveBeenCalledOnce());
    // Some browsers announce it after the registration
    registration.dispatchEvent(new Event('updatefound'));
    first.become('redundant');
    expect(warn.mock.calls).toEqual([[expect.stringContaining(`The service worker http://localhost${url} could not be installed`)]]);
    // The one a later version replaces was installed
    const second = registration.find();
    ['installed', 'activating', 'activated', 'redundant'].forEach(state => second.become(state));
    expect(warn).toHaveBeenCalledOnce();
    registration.find().become('redundant');
    expect(warn).toHaveBeenCalledTimes(2);
    registration.installing = null;
    registration.dispatchEvent(new Event('updatefound'));
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('warns once about a version found, and not installed, while the page was still loading', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    const { registration } = container;
    container.ready = Promise.resolve(registration);
    registerServiceWorker({ url });
    await container.ready;
    registration.find().become('redundant');
    expect(warn).toHaveBeenCalledOnce();
    // Watched again once registered
    dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(container.register).toHaveBeenCalledOnce());
    registration.find().become('redundant');
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('looks for a version asked for before the registration once it is done', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    const checked = registerServiceWorker({ url }).check();
    await Promise.resolve();
    expect(container.update).not.toHaveBeenCalled();
    dispatchEvent(new Event('load'));
    await checked;
    expect(container.update).toHaveBeenCalledOnce();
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
    await container.takeOver('same');
    expect(container.asked).toEqual([[new URL('/assets/main.js', location.href).href]]);
    updates.apply();
    expect([updates.available, reload.mock.calls.length]).toEqual([false, 0]);
    await container.takeOver('older');
    expect([updates.available, listener.mock.calls.length, stopped.mock.calls.length]).toEqual([true, 1, 0]);
    updates.apply();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('loads the document, which a router would take as a navigation of its own, the event of the reload coming at once or, in WebKit, later', async () => {
    class NavigateEvent extends Event {
      get canIntercept(): boolean {
        return true;
      }
    }

    const navigation = new EventTarget();
    vi.stubGlobal('NavigateEvent', NavigateEvent);
    vi.stubGlobal('navigation', navigation);
    const seen = new Array<boolean>();
    // As a router does, added before
    navigation.addEventListener('navigate', event => seen.push((event as NavigateEvent).canIntercept));
    const navigate = (): void => void navigation.dispatchEvent(new NavigateEvent('navigate'));
    const reload = vi.spyOn(location, 'reload').mockImplementation(navigate);
    const updates = registerServiceWorker({ url });
    await container.takeOver('same');
    await container.takeOver('same');
    updates.apply();
    navigate();
    expect(seen.splice(0)).toEqual([false, true]);

    reload.mockImplementation(() => undefined);
    updates.apply();
    // Clicked twice
    updates.apply();
    navigate();
    navigate();
    expect(seen).toEqual([false, true]);
  });

  it('takes a worker after another as a new version for a page with no script', async () => {
    const updates = registerServiceWorker({ url });
    await container.takeOver('same');
    expect(updates.available).toBe(false);
    await container.takeOver('same');
    expect(updates.available).toBe(true);
  });

  it.each(['older', 'unknown'] as const)('tells when a worker answering "%s" takes over', async answer => {
    addScript('/assets/main.js');
    const updates = registerServiceWorker({ url });
    await container.takeOver(answer);
    expect(updates.available).toBe(true);
  });

  it.each([['older', true], ['same', false], ['unknown', false]] as const)('asks the worker which took over before the call: "%s"', async (answer, available) => {
    addScript('/assets/main.js');
    container.control(answer);
    const updates = registerServiceWorker({ url });
    await answered();
    expect([container.asked.length, updates.available]).toEqual([1, available]);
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

  it('tells whether looking found a new version, being downloaded or ready', async () => {
    const { registration } = container;
    const updates = registerServiceWorker({ url });
    expect(await updates.check()).toBe(false);
    registration.installing = new FakeWorker();
    expect(await updates.check()).toBe(true);
    registration.installing = null;
    registration.waiting = {};
    expect(await updates.check()).toBe(true);
    // The first one of the page is no new version
    registration.active = null;
    expect(await updates.check()).toBe(false);
    registration.active = {};
    registration.waiting = null;
    await container.takeOver('same');
    await container.takeOver('older');
    expect(await updates.check()).toBe(true);
  });

  it('registers the worker again when its first installation failed', async () => {
    vi.useFakeTimers();
    const { registration } = container;
    registration.active = null;
    container.register.mockResolvedValueOnce(registration).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new FakeRegistration());
    const updates = registerServiceWorker({ url });
    await expect(updates.check()).rejects.toThrow('offline');
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect([container.register.mock.calls.length, container.update.mock.calls.length]).toEqual([3, 0]);
    expect(await updates.check()).toBe(false);
    expect(container.register).toHaveBeenCalledTimes(3);
  });

  it('registers the worker later when it could not at first, as without the network', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    container.register.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('still offline'));
    const updates = registerServiceWorker({ url });
    await expect(updates.check()).rejects.toThrow('still offline');
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect([container.register.mock.calls.length, container.update.mock.calls.length]).toEqual([3, 0]);
    expect(await updates.check()).toBe(false);
    expect([container.register.mock.calls.length, container.update.mock.calls.length]).toEqual([3, 1]);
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
