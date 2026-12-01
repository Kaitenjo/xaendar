import { CustomElement } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { I18nService } from '../core/i18n/i18n.service';
import { RouterService } from '../core/router/router.service';

/**
 * The base of the pages of the documentation: their templates read the texts and the language from the services it
 * injects (`t(i18n.translations(), 'pages.…')`, `router.lang()`).
 */
export abstract class PageElement extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The router of the documentation, injected at the first read.
   */
  @Inject(RouterService)
  public accessor router!: RouterService;
}
