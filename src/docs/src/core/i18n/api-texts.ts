import { signal } from '@xaendar/core/signals';
import { packageFile, type ApiPackageName, type ApiPackageTexts } from '../../pages/reference/api/api.data';
import type { Lang } from './lang.utils';

/**
 * Loads the texts of the API reference, one file per language and package, on demand.
 */
export const API_TEXT_SOURCES = import.meta.glob<ApiPackageTexts>('../../i18n/api/*/*.json', { import: 'default' });

/**
 * The texts loaded so far, by file. The files never change while the site runs, so the browser and every page the
 * server renders share them: a cache of the module, never the state of a document.
 */
const loaded = signal<Readonly<Record<string, ApiPackageTexts>>>({});

/**
 * The requests made so far, by file: each file is loaded once, a failed request being forgotten.
 */
const requests = new Map<string, Promise<ApiPackageTexts>>();

/**
 * The key of the texts of a package in a language.
 *
 * @param lang - The language.
 * @param name - The package.
 * @returns The path of its file, as `API_TEXT_SOURCES` names it.
 */
function keyOf(lang: Lang, name: ApiPackageName): string {
  return `../../i18n/api/${lang}/${packageFile(name)}.json`;
}

/**
 * Gives the texts of the API of a package in a language once loaded: a binding reading them runs again when they are.
 *
 * @param lang - The language.
 * @param name - The package.
 * @returns Its texts, `undefined` until {@link loadApiTexts} has loaded them.
 */
export function apiTextsOf(lang: Lang, name: ApiPackageName): ApiPackageTexts | undefined {
  return loaded()[keyOf(lang, name)];
}

/**
 * Loads the texts of the API of a package in a language, once: the next request after a failure tries again.
 *
 * @param lang - The language.
 * @param name - The package.
 * @returns A promise resolving to its texts, which {@link apiTextsOf} then gives.
 */
export function loadApiTexts(lang: Lang, name: ApiPackageName): Promise<ApiPackageTexts> {
  const key = keyOf(lang, name);
  let request = requests.get(key);
  if (!request) {
    request = API_TEXT_SOURCES[key]().then(texts => {
      loaded.set({ ...loaded(), [key]: texts });
      return texts;
    }, (error: unknown) => {
      requests.delete(key);
      throw error;
    });
    requests.set(key, request);
  }

  return request;
}
