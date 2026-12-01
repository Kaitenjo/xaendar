import { CustomElement, WebComponent } from '@xaendar/core';
import { computed } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import { RouterService } from '../../core/router/router.service';
import type { DocsPage } from '../../core/routes/routes';
import { findNeighbours, pageTitle } from '../../core/routes/routes';

/**
 * Links to the previous and the next page, in reading order.
 */
@WebComponent({
  selector: 'docs-pager',
  styleUrl: './docs-pager.xd.component.css',
  templateUrl: './docs-pager.xd.component.html'
})
export class DocsPagerComponent extends CustomElement {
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
  /**
   * The page before the one being read.
   */
  public readonly previous = computed(() => this._computePrevious());
  /**
   * The page after the one being read.
   */
  public readonly next = computed(() => this._computeNext());

  /**
   * Reads the title of a page, in the current language.
   *
   * @param page - The page, if any.
   * @returns The title of the page, empty without a page.
   */
  public titleOf(page: DocsPage | undefined): string {
    return page ? pageTitle(page, this.i18n.translations()) : '';
  }

  /**
   * Computes the value of `previous`.
   *
   * @returns The page before the one being read.
   */
  private _computePrevious(): DocsPage | undefined {
    return findNeighbours(this.router.path()).previous;
  }

  /**
   * Computes the value of `next`.
   *
   * @returns The page after the one being read.
   */
  private _computeNext(): DocsPage | undefined {
    return findNeighbours(this.router.path()).next;
  }
}
