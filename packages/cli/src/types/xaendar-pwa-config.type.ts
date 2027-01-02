import type { PwaOptions } from '@xaendar/pwa/vite';

/**
 * The service worker of a project, in the `pwa` of its `xaendar.json`: the options of the plugin `pwa` of `@xaendar/pwa/vite`. `worker`
 * is relative to the folder of the file; `pages` is always `network` with `ssr`.
 */
export type XaendarPwaConfig = Pick<PwaOptions, 'pages' | 'offline' | 'serverPaths' | 'exclude' | 'include' | 'lazy' | 'worker' | 'file' | 'remove'>;
