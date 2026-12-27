import { pwa } from '@xaendar/pwa/vite';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { XaendarConfig } from '../../types/xaendar-config.type';

/**
 * Creates the plugin writing the service worker of the project in the working directory, when its `xaendar.json` has `pwa`: a project
 * rendering its pages on the server leaves them to it, any other opens its `index.html` whichever the URL, unless its `pages` tells otherwise.
 *
 * @param config - The content of the file.
 * @returns The plugin, none without `pwa`.
 */
export function createPwaPlugins(config: XaendarConfig | undefined): Plugin[] {
  if (!config?.pwa) {
    return [];
  }

  const options = config.pwa === true ? {} : config.pwa;
  return [pwa({
    ...options,
    worker: options.worker && resolve(process.cwd(), options.worker),
    pages: config.ssr ? 'network' : options.pages
  })];
}
