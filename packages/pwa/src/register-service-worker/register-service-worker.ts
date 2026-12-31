import type { PageVersion } from '../types/page-version.type';
import type { ServiceWorkerOptions } from '../types/service-worker-options.type';
import type { ServiceWorkerUpdates } from '../types/service-worker-updates.type';
import { toScriptUrl } from '../utils/script-url/script-url.utils';

/**
 * The URL of the service worker, which the plugin writes in place of this name in a build: nothing declares it in development, in the specs
 * and on the server.
 */
declare const __PWA_SERVICE_WORKER__: string | undefined;

/**
 * An hour, in milliseconds.
 */
const HOUR = 3_600_000;

/**
 * The longest delay of a timer, almost 25 days: browsers take a longer one, `Infinity` included, as none.
 */
const LONGEST_DELAY = 2 ** 31 - 1;

/**
 * Registers the service worker of the application once the page is loaded, and tells when a newer version than the one the page
 * runs is ready. The page is never loaded again on its own: it goes on with the files of its version until
 * {@link ServiceWorkerUpdates.apply} or the next load.
 *
 * Nothing is registered in development, on the server, nor where the browser has no service workers (a page neither on
 * `https` nor on `localhost`): `available` then stays `false`. Where a `Content-Security-Policy` requires Trusted Types, its
 * `trusted-types` allows the policy `xaendar#service-worker`.
 *
 * @param options - The URL of the service worker and how often a page left open looks for a new version.
 * @returns The updates, a store any framework reads.
 *
 * @example
 * export const updates = registerServiceWorker();
 * // With the signals of Xaendar
 * export const updateAvailable = fromExternal(updates.subscribe, () => updates.available);
 */
export function registerServiceWorker({ url = typeof __PWA_SERVICE_WORKER__ === 'undefined' ? undefined : __PWA_SERVICE_WORKER__, checkEvery = HOUR }: ServiceWorkerOptions = {}): ServiceWorkerUpdates {
  const container = globalThis.navigator?.serviceWorker as ServiceWorkerContainer | undefined;
  const listeners = new Set<() => void>();
  let available = false;
  let look = async (): Promise<boolean> => false;
  if (url && container) {
    watchVersions(container, new URL(url, document.baseURI).href, () => {
      available = true;
      listeners.forEach(listener => listener());
    });
    // With a worker of an earlier visit, the browser looks for a new version while the page is still loading
    container.ready.then(watchInstallations);

    const register = async (): Promise<ServiceWorkerRegistration> => {
      // Its downloads wait for the ones of the page
      if (document.readyState !== 'complete') {
        await new Promise(loaded => addEventListener('load', loaded, { once: true }));
      }

      // The browser asks the server for the worker, never its own cache, whatever the headers of the file
      const registered = await container.register(toScriptUrl(url), { updateViaCache: 'none' });
      watchInstallations(registered);
      return registered;
    };

    let registration = register();
    registration.catch(error => console.warn('The service worker %s could not be registered: the application works without it.', url, error));
    look = async () => {
      const registered = await registration.catch(() => undefined);
      if (!registered || !(registered.active ?? registered.waiting ?? registered.installing)) {
        // Not registered, or forgotten by the browser since its first installation failed: another registration tries again
        registration = register();
        await registration;
        return available;
      }

      await registered.update();
      return available || !!(registered.active && (registered.installing ?? registered.waiting));
    };

    if (checkEvery > 0) {
      // Without the network there is nothing to find
      setInterval(() => look().catch(() => undefined), Math.min(checkEvery, LONGEST_DELAY));
    }
  }

  return {
    get available() {
      return available;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    apply() {
      if (available) {
        loadDocument();
      }
    },
    check: () => look()
  };
}

/**
 * Loads the document again. A router on the Navigation API may take a reload the page asks for as a navigation of its own, creating the
 * page again with the scripts it has: while the page asks for this one, the events say they cannot be intercepted, as the ones of
 * a document of another site, which a router leaves to the browser. N.B. Deliberate: Chromium runs the listeners of `navigation` in the
 * order they were added, capturing or not, so that none can stop the event before a router added earlier. A listener added now, after
 * the ones of the router, ends it: WebKit fires the event of a reload in a later task.
 */
function loadDocument(): void {
  const prototype = globalThis.NavigateEvent?.prototype;
  const canIntercept = prototype && Object.getOwnPropertyDescriptor(prototype, 'canIntercept');
  // Asked twice, the event of the first one is still to come in WebKit
  if (canIntercept && canIntercept.get !== neverIntercepted) {
    Object.defineProperty(prototype, 'canIntercept', { configurable: true, get: neverIntercepted });
    navigation.addEventListener('navigate', () => Object.defineProperty(prototype, 'canIntercept', canIntercept), { once: true });
  }

  location.reload();
}

/**
 * Tells that a navigation cannot be intercepted, in place of `NavigateEvent.canIntercept` (see {@link loadDocument}).
 *
 * @returns `false`.
 */
function neverIntercepted(): boolean {
  return false;
}

/**
 * Warns about each version that could not be installed: `register()` ends before the installation, whose error only the console of the
 * worker shows. The same registration may be watched twice: its listeners, functions of the module, are added once.
 *
 * @param registration - The registration of the worker.
 */
function watchInstallations(registration: ServiceWorkerRegistration): void {
  registration.addEventListener('updatefound', watchFound);
  // The first state after `installing` tells: a worker given up later was installed
  registration.installing?.addEventListener('statechange', warnFailure, { once: true });
}

/**
 * Watches the installation of the version a registration found.
 *
 * @param event - The `updatefound` of the registration.
 */
function watchFound({ target }: Event): void {
  watchInstallations(target as ServiceWorkerRegistration);
}

/**
 * Warns when the installation of a worker ended without it.
 *
 * @param event - The `statechange` of the worker.
 */
function warnFailure({ target }: Event): void {
  const { state, scriptURL } = target as ServiceWorker;
  if (state === 'redundant') {
    console.warn(`The service worker ${scriptURL} could not be installed: the application goes on without it, or with the version before. The console of the worker tells why.`);
  }
}

/**
 * Tells when the page is of an older version than the service worker in control: the one taking over, or the one that did before this
 * function was called, by a module loaded late. A worker already there may be the older one instead, when the server released a version
 * the browser has not installed yet: only its certain answer counts.
 *
 * @param container - The service workers of the page.
 * @param url - The URL of the worker.
 * @param changed - Called when the version of the page is an old one.
 */
function watchVersions(container: ServiceWorkerContainer, url: string, changed: () => void): void {
  const folder = new URL('.', url).href;
  let controlled = !!container.controller;

  /**
   * Asks the worker in control which version the page is of.
   *
   * @param takesOver - Whether the worker takes over the page now.
   */
  const ask = (takesOver: boolean): void => {
    const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'), script => script.src).filter(src => src.startsWith(folder));
    if (takesOver && controlled && !scripts.length) {
      // No script tells the version of the page: a worker after another one is a new version
      changed();
      return;
    }

    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }: MessageEvent<PageVersion>) => {
      port1.close();
      if (data === 'older' || (takesOver && data === 'unknown')) {
        changed();
      }
    };
    // A worker removed at once leaves no controller
    container.controller?.postMessage({ type: 'pwa:version', scripts }, [port2]);
  };

  if (controlled) {
    ask(false);
  }

  container.addEventListener('controllerchange', () => {
    ask(true);
    controlled = true;
  });
}
