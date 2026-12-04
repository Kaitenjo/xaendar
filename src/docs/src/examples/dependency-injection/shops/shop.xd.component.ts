import { CustomElement, Property, WebComponent } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import { Provide } from '@xaendar/di';
import { CartService } from './cart.service';

/**
 * A shop: it provides a cart, which the products and the badge of its template inject.
 */
@WebComponent({
  selector: 'ex-shop',
  styleUrl: './shop.css',
  templateUrl: './shop.xd.component.html'
})
@Provide([CartService])
export class ShopComponent extends CustomElement {
  /**
   * The name of the shop.
   */
  @Property('')
  public accessor name!: InputSignal<string>;
}
