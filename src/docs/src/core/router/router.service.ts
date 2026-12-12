import { computed, signal } from '@xaendar/core/signals';
import { navPathOf } from '../routes/routes';
import type { Lang, Route } from './route-hash.utils';
import { formatHash, isLang, parseHash } from './route-hash.utils';

/**
 * The router of the documentation: the route it displays derives from the hash of the location. The bootstrap of the
 * browser gives the class to the root of the document, the entry of the server one instance to the root of every
 * document (`provideRoot`); the components inject it.
 */
export class RouterService {
  /**
   * The route currently displayed.
   */
  public readonly route = computed(() => this._computeRoute());
  /**
   * The language the documentation is currently read in.
   */
  public readonly lang = computed(() => this._computeLang());
  /**
   * The path of the page currently displayed.
   */
  public readonly path = computed(() => this._computePath());
  /**
   * The path of the navigation entry of the page currently displayed: the pages of the symbols of the API reference
   * highlight the reference.
   */
  public readonly navPath = computed(() => this._computeNavPath());
  /**
   * Key under which the language last chosen by the reader is stored.
   */
  private static readonly _langStorageKey = 'xaendar-docs-lang';
  /**
   * The current location hash. The whole application state of the router derives from it.
   *
   * It starts empty, as the server sees it: the hash is never sent to the server, which renders the home page whatever
   * page the URL asks for. The browser hydrates that HTML with the same route, so that it adopts every block the server
   * rendered instead of finding other ones there, then follows the location (see {@link followLocation}).
   */
  private readonly _hash = signal('');
  /**
   * The language used when the location does not specify one. It starts as the server renders, in English, the language
   * of `index.html`: the server knows nothing of the reader, the language of the machine it runs on says nothing of them,
   * and the `localStorage` of Node, without a file, only warns. The browser then reads the preferred one (see
   * {@link followLocation}).
   */
  private readonly _fallbackLang = signal<Lang>('en');
  /**
   * Whether the reader moved to another page since the router follows the location (see {@link followLocation}).
   */
  private _navigated = false;

  /**
   * Reads the route the location of the browser asks for, which the router displays once it follows the location.
   *
   * @returns The route of the location.
   */
  public locationRoute(): Route {
    return parseHash(location.hash, this._readPreferredLang());
  }

  /**
   * Makes the router follow the location of the browser, once the page the server rendered is hydrated: it displays the
   * route of the location, in the preferred language when the location does not specify one, and the next ones as the
   * hash changes. Another page is displayed from its top; a switch of language keeps the reader where they are.
   */
  public followLocation(): void {
    this._fallbackLang.set(this._readPreferredLang());
    this._hash.set(location.hash);
    globalThis.addEventListener('hashchange', () => {
      const previous = this.path();
      this._hash.set(location.hash);
      if (this.path() !== previous) {
        this._navigated = true;
        globalThis.scrollTo({ top: 0 });
      }
    });
  }

  /**
   * Tells whether the page displayed was reached by the reader: the router followed a change of the location to another
   * page since it follows it, rather than the page of the location the document was opened at.
   *
   * @returns `true` once the location changed to another page since {@link followLocation}.
   */
  public hasNavigated(): boolean {
    return this._navigated;
  }

  /**
   * Builds the link to a page.
   *
   * @param target - The path of the page.
   * @param targetLang - The language of the page, the current one by default.
   * @returns The `href` of the page.
   */
  public href(target: string, targetLang: Lang = this.lang()): string {
    return formatHash({ lang: targetLang, path: target });
  }

  /**
   * Displays a page.
   *
   * @param target - The path of the page.
   * @param targetLang - The language of the page, the current one by default.
   */
  public navigate(target: string, targetLang: Lang = this.lang()): void {
    location.hash = this.href(target, targetLang);
  }

  /**
   * Displays the current page in another language, and remembers the choice.
   *
   * @param targetLang - The language to switch to.
   */
  public switchLang(targetLang: Lang): void {
    try {
      localStorage.setItem(RouterService._langStorageKey, targetLang);
    } catch {
      // The choice is still applied, it just won't be remembered
    }

    this.navigate(this.path(), targetLang);
  }

  /**
   * Reads the language to use when the location does not specify one: the one last chosen by
   * the reader, otherwise the browser language.
   *
   * @returns The preferred language.
   */
  private _readPreferredLang(): Lang {
    try {
      const stored = localStorage.getItem(RouterService._langStorageKey);
      if (isLang(stored)) {
        return stored;
      }
    } catch {
      // Storage can be unavailable (e.g. blocked site data): the browser language is used instead
    }

    return navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en';
  }

  /**
   * Computes the value of `route`.
   *
   * @returns The route currently displayed.
   */
  private _computeRoute(): Route {
    return parseHash(this._hash(), this._fallbackLang());
  }

  /**
   * Computes the value of `lang`.
   *
   * @returns The language the documentation is currently read in.
   */
  private _computeLang(): Lang {
    return this.route().lang;
  }

  /**
   * Computes the value of `path`.
   *
   * @returns The path of the page currently displayed.
   */
  private _computePath(): string {
    return this.route().path;
  }

  /**
   * Computes the value of `navPath`.
   *
   * @returns The path of the navigation entry of the page currently displayed.
   */
  private _computeNavPath(): string {
    return navPathOf(this.path());
  }
}
