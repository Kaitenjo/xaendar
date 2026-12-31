import { type StatsListener, unwatchFile, watchFile } from 'node:fs';
import { RESOLVED_I18N_MODULE } from '../../costants/i18n-module';
import { RESOLVED_TEMPLATE_MODULE_PREFIX } from '../../costants/template-module-prefix';
import type { I18nLocaleState } from '../../types/i18n-locale-state.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { reloadLocaleCatalog } from '../i18n-locale/i18n-locale.utils';
import { reloadCatalogs } from '../i18n-runtime/i18n-runtime.utils';

/**
 * How often, in milliseconds, the dev server looks at the catalogs.
 */
const WATCH_INTERVAL = 200;

/**
 * Follows the catalogs of an application in the dev server: the page is loaded again once one is changed, removed or
 * written again (see {@link updateCatalogs}).
 *
 * N.B. Deliberate: not the watcher of Vite, which forgets a file outside of its root once it is removed, and its folder too
 * when it goes with it, though a change of branch writes them again.
 *
 * @param state - The shared plugin state, holding the dev server.
 * @param catalogs - What the dev server follows of the catalogs.
 * @returns A function that stops following them.
 */
export function followCatalogs(state: XaendarPluginState, catalogs: I18nLocaleState): () => void {
  const onChange: StatsListener = (current, previous) => {
    // Told of a file read too, and once of one that does not exist
    if (current.mtimeMs !== previous.mtimeMs) {
      updateCatalogs(state, catalogs, Date.now());
    }
  };

  for (const file of catalogs.files) {
    watchFile(file, { interval: WATCH_INTERVAL, persistent: false }, onChange);
  }

  return () => {
    for (const file of catalogs.files) {
      unwatchFile(file, onChange);
    }
  };
}

/**
 * Reads the catalogs again and reloads the page, once the modules made from them are invalidated in every environment: the
 * ones of the locales, the templates, whose code follows what each language does of the elements of a message, and the
 * modules whose messages are checked against them. A catalog that cannot be read is reported in the terminal and over the
 * page, which keeps the ones read before.
 *
 * N.B. Only those modules, never the whole graph: the server would evaluate the application again, defining its elements
 * twice.
 *
 * @param state - The shared plugin state, holding the dev server.
 * @param catalogs - What the dev server follows of the catalogs.
 * @param timestamp - The time of the update.
 */
function updateCatalogs(state: XaendarPluginState, { messageModules }: I18nLocaleState, timestamp: number): void {
  const { environments } = state.server!;
  try {
    if (state.i18nRuntime) {
      reloadCatalogs(state, state.i18nRuntime);
    } else {
      reloadLocaleCatalog(state);
    }
  } catch (error) {
    const { message } = error as Error;
    state.logError('', message);
    environments.client.hot.send({ type: 'error', err: { message, stack: '' } });
    return;
  }

  for (const { moduleGraph } of Object.values(environments)) {
    for (const [id, module] of moduleGraph.idToModuleMap) {
      if (id.startsWith(RESOLVED_I18N_MODULE) || id.startsWith(RESOLVED_TEMPLATE_MODULE_PREFIX) || messageModules.has(id)) {
        moduleGraph.invalidateModule(module, new Set(), timestamp, true);
      }
    }
  }

  environments.client.hot.send({ type: 'full-reload' });
}
