import { computed } from '@xaendar/core/signals';
import { inject } from '@xaendar/di';
import { RouterService } from '../router/router.service';
import { LANGS } from './lang.utils';
import { messagesOf, type Messages } from './messages';

/**
 * The texts of the documentation, in the language of the route. The root of each document creates it, after the
 * router (`provideRoot`); the components inject it. The texts themselves are shared by every document (see
 * `messagesOf`): the guards of the routes load the ones of a language before any of its pages is shown.
 */
export class I18nService {
  /**
   * The texts of the documentation in the current language. Templates read it from the injected service
   * (`t(i18n.translations(), 'pages.…')`): bindings reading it are reactive. While the texts of the language of the
   * route cannot be loaded, the error page reads the ones of another language.
   *
   * @throws When no texts are loaded yet.
   */
  public readonly translations = computed(() => this._computeTranslations());
  /**
   * The router whose language the texts follow.
   */
  private readonly _router = inject(RouterService);

  /**
   * Computes the value of `translations`.
   *
   * @returns The texts of the language of the route, else of the first language loaded.
   * @throws When no language is loaded yet.
   */
  private _computeTranslations(): Messages {
    const messages = messagesOf(this._router.lang()) ?? LANGS.map(messagesOf).find(loaded => loaded);
    if (!messages) {
      throw new Error('The texts of the documentation are read before being loaded: the guards of the routes load them');
    }

    return messages;
  }
}
