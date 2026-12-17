import { signal } from '@xaendar/core/signals';
import type en from '../../i18n/en.json';
import type { Lang } from './lang.utils';

/**
 * The texts of the documentation in one language. The English file defines the shape every
 * language must provide.
 */
export type Messages = typeof en;

/**
 * Loads the texts of each language: Vite emits each file as a module of its own, which the browser and the server
 * import alike, the server having no `fetch` for the files of the build.
 */
export const MESSAGE_SOURCES: Record<Lang, () => Promise<Messages>> = {
  en: () => import('../../i18n/en.json').then(module => module.default),
  it: () => import('../../i18n/it.json').then(module => module.default)
};

/**
 * The texts loaded so far, by language. The files never change while the site runs, so the browser and every page the
 * server renders share them: a cache of the module, never the state of a document.
 */
const loaded = signal<Partial<Record<Lang, Messages>>>({});

/**
 * The requests made so far, by language: each file is loaded once, a failed request being forgotten.
 */
const requests = new Map<Lang, Promise<Messages>>();

/**
 * Gives the texts of a language once loaded: a binding reading them runs again when they are.
 *
 * @param lang - The language.
 * @returns Its texts, `undefined` until {@link loadMessages} has loaded them.
 */
export function messagesOf(lang: Lang): Messages | undefined {
  return loaded()[lang];
}

/**
 * Loads the texts of a language, once: the next request after a failure tries again.
 *
 * @param lang - The language.
 * @returns A promise resolving to its texts, which {@link messagesOf} then gives.
 */
export function loadMessages(lang: Lang): Promise<Messages> {
  let request = requests.get(lang);
  if (!request) {
    request = MESSAGE_SOURCES[lang]().then(messages => {
      loaded.set({ ...loaded(), [lang]: messages });
      return messages;
    }, (error: unknown) => {
      requests.delete(lang);
      throw error;
    });
    requests.set(lang, request);
  }

  return request;
}
