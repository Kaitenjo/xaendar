import { CustomElement, WebComponent } from '@xaendar/core';
import { virtualRows } from '@xaendar/directives';
import { httpResource } from '@xaendar/http';
import { computed, signal } from '@xaendar/reactivity';
import { ChildBox } from './child-box.xd.component';

/**
 * Uses all that writes HTML, styles or scripts.
 */
@WebComponent({
  selector: 'csp-page',
  templateUrl: './csp-page.xd.component.html'
})
export class CspPage extends CustomElement {
  /**
   * Changed by the button.
   */
  public readonly count = signal(1);

  /**
   * An inline style following the count.
   */
  public readonly width = computed(() => `${this.count() * 10}px`);

  /**
   * The part of the page sent late.
   */
  public readonly answer = httpResource<unknown>(() => 'api/echo?ms=200', { owner: this });

  /**
   * The component of the outlet.
   */
  public readonly outlet = ChildBox;

  /**
   * The rows of the virtual list.
   */
  public readonly rows = virtualRows(() => Array.from({ length: 500 }, (_, index) => index), { size: 20 });
}
