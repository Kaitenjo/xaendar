import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { CartService } from './cart.service';
import { CatalogService } from './catalog.service';

/**
 * The products of a shop: the catalog of the root, added to the cart of the shop around it.
 */
@WebComponent({
  selector: 'ex-shop-products',
  styleUrl: './shop-products.css',
  templateUrl: './shop-products.xd.component.html'
})
export class ShopProductsComponent extends CustomElement {
  /**
   * The cart of the closest shop.
   */
  @Inject(CartService)
  public accessor cart!: CartService;
  /**
   * The catalog, the same for every shop.
   */
  @Inject(CatalogService)
  public accessor catalog!: CatalogService;
}
