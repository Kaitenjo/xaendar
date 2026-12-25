import type { PwaOptions } from '@xaendar/pwa/vite';

/**
 * The service worker of a project, in the `pwa` of its `xaendar.json`: the options of the plugin `pwa` of `@xaendar/pwa/vite`, but what
 * the rest of the file tells (`pages`, from `ssr`). `worker` is relative to the folder of the file.
 */
export type XaendarPwaConfig = Pick<PwaOptions, 'offline' | 'serverPaths' | 'exclude' | 'worker' | 'file' | 'remove'>;
