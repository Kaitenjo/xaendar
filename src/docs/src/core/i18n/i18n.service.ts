import { computed, effect, signal } from '@xaendar/core/signals';
import type en from '../../i18n/en.json';
import type { Lang } from '../router/route-hash.utils';
import type { RouterService } from '../router/router.service';

/**
 * The texts of the documentation in one language. The English file defines the shape every
 * language must provide.
 */
export type Messages = typeof en;

/**
 * The texts of the documentation, in the language of the route. In the browser the root of the document creates it and
 * an initializer of the bootstrap loads its texts (`provideInitializer`); the entry of the server creates it, loads its
 * texts and gives it to the root of every document (`provideRoot`), so that every page it renders finds them loaded.
 * The components inject it.
 */
export class I18nService {
  /**
   * The texts of the documentation in the current language. Templates read it from the injected service
   * (`t(i18n.translations(), 'pages.…')`): bindings reading it are reactive.
   *
   * @throws When read before {@link load} or {@link start} has loaded a language.
   */
  public readonly translations = computed(() => this._computeTranslations());
  /**
   * Whether the texts of the language of the route could not be loaded, in the browser (the site was updated since the
   * document was opened, or the reader is offline): the texts and the language of the document stay the previous ones,
   * and the outlet tells the reader to reload the site.
   */
  public readonly failed = computed(() => this._failed());
  /**
   * Loads the texts of each language: Vite emits each file as a module of its own, which the browser and the server
   * import alike, the server having no `fetch` for the files of the build.
   */
  private readonly _sources: Readonly<Record<Lang, () => Promise<Messages>>> = {
    en: () => import('../../i18n/en.json').then(module => module.default),
    it: () => import('../../i18n/it.json').then(module => module.default)
  };
  /**
   * The requests made so far, by language: each file is loaded once.
   */
  private readonly _requests = new Map<Lang, Promise<Messages>>();
  /**
   * The texts of the language loaded last.
   */
  private readonly _loaded = signal<Messages | undefined>(undefined);
  /**
   * Whether the texts of the language of the route could not be loaded.
   */
  private readonly _failed = signal(false);

  /**
   * Loads the texts of a language, once.
   *
   * @param target - The language to load.
   * @returns The texts of the language.
   */
  public loadMessages(target: Lang): Promise<Messages> {
    let request = this._requests.get(target);
    if (!request) {
      request = this._sources[target]().catch((error: unknown) => {
        // A failed request is forgotten, so that the next switch to the language tries again
        this._requests.delete(target);
        throw error;
      });
      this._requests.set(target, request);
    }

    return request;
  }

  /**
   * Loads the texts of a language and displays them.
   *
   * @param target - The language.
   * @returns A promise resolved once the texts can be read.
   */
  public async load(target: Lang): Promise<void> {
    this._loaded.set(await this.loadMessages(target));
  }

  /**
   * Loads the texts of the current language, then, in the browser, keeps {@link translations} in the language of the
   * route: the texts of another language replace the current ones as soon as they are loaded, and the language of the
   * document with them. Texts that cannot be loaded leave both as they are, and set {@link failed}; the next switch to
   * the language tries again. The server renders in the language it starts with, and has no document to write it on.
   *
   * @param router - The router whose language the texts follow.
   * @returns A promise resolved once the texts can be read.
   */
  public async start(router: RouterService): Promise<void> {
    await this.load(router.lang());
    if (!globalThis.document) {
      return;
    }

    effect(() => {
      const target = router.lang();
      this.loadMessages(target).then(messages => {
        // A quicker switch to another language may have happened meanwhile
        if (router.lang() === target) {
          this._loaded.set(messages);
          this._failed.set(false);
          document.documentElement.lang = target;
        }
      }, (error: unknown) => {
        console.error(error);
        if (router.lang() === target) {
          this._failed.set(true);
        }
      });
    });
  }

  /**
   * Computes the value of `translations`.
   *
   * @returns The texts of the language loaded last.
   * @throws When no language is loaded yet.
   */
  private _computeTranslations(): Messages {
    const messages = this._loaded();
    if (!messages) {
      throw new Error('The texts of the documentation are read before being loaded: await I18nService.start() first');
    }

    return messages;
  }
}
