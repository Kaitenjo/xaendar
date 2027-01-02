import type { PageVersion } from './page-version.type';

/**
 * An event of a service worker which lasts as long as a promise.
 */
export type WorkerEvent = {
  readonly waitUntil: (promise: Promise<unknown>) => void;
};

/**
 * A page open, or a worker one started.
 */
export type WorkerClient = {
  readonly id: string;
  readonly type: string;
  /**
   * The URL it was opened at.
   */
  readonly url: string;
};

/**
 * A request of a page.
 */
export type WorkerFetchEvent = WorkerEvent & {
  readonly request: Request;
  /**
   * The `id` of the {@link WorkerClient} asking.
   */
  readonly clientId: string;
  readonly preloadResponse?: Promise<Response | undefined>;
  readonly respondWith: (response: Promise<Response>) => void;
};

/**
 * A message of a page, whose answer goes to the port it comes with.
 */
export type WorkerMessageEvent = WorkerEvent & {
  readonly data: { readonly type?: string, readonly scripts: readonly string[] } | undefined;
  readonly source: Pick<WorkerClient, 'id'>;
  readonly ports: readonly { readonly postMessage: (answer: PageVersion) => void }[];
};

/**
 * The part of `ServiceWorkerGlobalScope` the worker uses: its types are in the `webworker` library of TypeScript, which cannot
 * be loaded with the one of the pages.
 */
export type WorkerScope = {
  readonly location: { readonly href: string };
  readonly navigator: { readonly languages: readonly string[] };
  readonly caches: CacheStorage;
  readonly registration: {
    readonly active: { readonly state: string } | null;
    readonly navigationPreload?: { readonly enable: () => Promise<void>, readonly disable: () => Promise<void> };
    readonly unregister: () => Promise<boolean>;
  };
  readonly clients: {
    readonly claim: () => Promise<void>;
    readonly matchAll: (options: { readonly type: 'all' }) => Promise<readonly WorkerClient[]>;
  };
  readonly fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
  readonly skipWaiting: () => Promise<void>;
  readonly addEventListener: {
    (type: 'install' | 'activate', listener: (event: WorkerEvent) => void): void;
    (type: 'fetch', listener: (event: WorkerFetchEvent) => void): void;
    (type: 'message', listener: (event: WorkerMessageEvent) => void): void;
  };
};
