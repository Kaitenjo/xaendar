import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Gives a URL to what shows an image, which runs no script of it, and to what opens a document, which does.
 */
@WebComponent({
  selector: 'media-page',
  templateUrl: './media-page.xd.component.html'
})
export class MediaPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The URL.
   */
  public readonly url = computed(() => this.router.query()['u'] ?? '');

  /**
   * An image of the megabytes the attack asks, as a URL.
   */
  public readonly large = signal('');

  /**
   * Gives the elements a long URL, whose last character is wrong.
   *
   * @param event - The click, whose `detail` holds the megabytes.
   */
  public grow({ detail }: UIEvent): void {
    this.large.set(`data:image/png;base64,${'A'.repeat(detail * 1024 ** 2)}!`);
  }
}
