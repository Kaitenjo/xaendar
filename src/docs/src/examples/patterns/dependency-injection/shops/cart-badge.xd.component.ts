import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { CartService } from './cart.service';

/**
 * How many products the cart of the closest shop holds.
 */
@WebComponent({
  selector: 'ex-cart-badge',
  templateUrl: './cart-badge.xd.component.html'
})
export class CartBadgeComponent extends CustomElement {
  /**
   * The cart of the closest shop, looked up at the first read and kept.
   */
  @Inject(CartService)
  public accessor cart!: CartService;
}
