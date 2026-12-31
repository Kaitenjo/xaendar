import { CustomElement, WebComponent } from '@xaendar/core';
import { virtualRows } from '@xaendar/directives';
import { Inject } from '@xaendar/di';
import { computed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * The directives that walk the tree, around and inside forms whose fields have the names the URL gives, and the HTML of a
 * user where the Tab key is held.
 */
@WebComponent({
  selector: 'directives-page',
  templateUrl: './directives-page.xd.component.html',
  styleUrl: './directives-page.css'
})
export class DirectivesPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The names of the fields, separated by commas in the URL.
   */
  public readonly names = computed(() => (this.router.query()['n'] ?? '').split(','));

  /**
   * An element of a user nested in itself, as many times as the URL says.
   */
  public readonly html = computed(() => '<pre>'.repeat(Number(this.router.query()['deep'] ?? 0)));

  /**
   * The rows of the virtual list that scrolls by itself.
   */
  public readonly rows = virtualRows(() => Array.from({ length: 5000 }, (_, index) => index), { size: 20 });

  /**
   * The ones of the list that scrolls with the page, which looks through the form for what scrolls it.
   */
  public readonly lines = virtualRows(() => Array.from({ length: 5000 }, (_, index) => index), { size: 20 });
}
