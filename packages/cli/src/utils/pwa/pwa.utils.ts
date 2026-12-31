import { pwa } from '@xaendar/pwa/vite';
import { relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import { isInside } from '../directory/directory.utils';

/**
 * Creates the plugin writing the service worker of the project in the working directory, when its `xaendar.json` has `pwa`: a project
 * rendering its pages on the server leaves them to it, any other opens its `index.html` whichever the URL, unless its `pages` tells otherwise.
 *
 * The worker stores the files the folder of the application holds, but for the packages of the libraries of a workspace, which
 * the build leaves there (see `createLibraryFoldersPlugin`) and no page loads.
 *
 * @param config - The content of the file.
 * @param libraries - The folders of the packages of the libraries, absolute.
 * @returns The plugin, after the one adding these folders to its `exclude`, none without `pwa`.
 */
export function createPwaPlugins(config: XaendarConfig | undefined, libraries: readonly string[] = []): Plugin[] {
  if (!config?.pwa) {
    return [];
  }

  const options = config.pwa === true ? {} : config.pwa;
  const exclude = [...options.exclude ?? []];
  return [
    {
      name: 'xaendar:pwa-libraries',
      // Known once the configuration of the project is read, before the plugin of the service worker lists the files
      configResolved({ root, build: { outDir } }) {
        const folder = resolve(root, outDir);
        for (const library of libraries) {
          if (library !== folder && isInside(library, folder)) {
            exclude.push(`${relative(folder, library).replaceAll(sep, '/')}/**`);
          }
        }
      }
    },
    pwa({
      ...options,
      exclude,
      worker: options.worker && resolve(process.cwd(), options.worker),
      pages: config.ssr ? 'network' : options.pages
    })
  ];
}
