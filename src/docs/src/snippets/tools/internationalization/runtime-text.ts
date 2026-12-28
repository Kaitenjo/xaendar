import { CustomElement, WebComponent } from '@xaendar/core';
import { msg } from '@xaendar/i18n';
import { computed } from '@xaendar/reactivity';

@WebComponent({
  selector: 'cart-button',
  templateUrl: './cart-button.xd.component.html'
})
export class CartButtonComponent extends CustomElement {
  /**
   * ✗ Read once, when the element is created: it stays in the language of that moment.
   */
  public readonly fixed = msg`Add to cart`;

  /**
   * ✓ Read by the binding each time, which follows the language.
   */
  public get label(): string {
    return msg`Add to cart`;
  }

  /**
   * ✓ The same, kept until the language changes.
   */
  public readonly hint = computed(() => msg`Delivered tomorrow`);
}
