import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Shows the HTML of a user: with the options of the sanitizer as they are, then with wide ones.
 */
@WebComponent({
  selector: 'html-page',
  templateUrl: './html-page.xd.component.html'
})
export class HtmlPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The HTML, repeated `n` times.
   */
  public readonly html = computed(() => (this.router.query()['h'] ?? '').repeat(Number(this.router.query()['n'] ?? 1)));

  /**
   * Options keeping what the default ones remove.
   */
  public readonly wide = {
    allowElements: ['x-*', 'admin-page', 'pay-page', 'form', 'input', 'button', 'svg', 'iframe', 'object', 'link'],
    allowAttributes: ['id', 'name', 'data-*', 'form[action]', 'style', 'iframe[src]', 'object[data]', 'link[href]']
  };
}
