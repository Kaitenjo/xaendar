/**
 * An event of a service worker which lasts as long as a promise.
 */
export type WorkerEvent = {
  readonly waitUntil: (promise: Promise<unknown>) => void;
};

/**
 * A request of a page.
 */
export type WorkerFetchEvent = {
  readonly request: Request;
  readonly preloadResponse?: Promise<Response | undefined>;
  readonly respondWith: (response: Promise<Response>) => void;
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
    readonly navigationPreload?: { readonly enable: () => Promise<void>, readonly disable: () => Promise<void> };
    readonly unregister: () => Promise<boolean>;
  };
  readonly clients: { readonly claim: () => Promise<void> };
  readonly fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
  readonly skipWaiting: () => Promise<void>;
  readonly addEventListener: {
    (type: 'install' | 'activate', listener: (event: WorkerEvent) => void): void;
    (type: 'fetch', listener: (event: WorkerFetchEvent) => void): void;
    (type: 'message', listener: (event: MessageEvent) => void): void;
  };
};
