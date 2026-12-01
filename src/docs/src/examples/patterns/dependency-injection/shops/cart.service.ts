import type { Computed } from '@xaendar/core/signals';
import { computed, signal } from '@xaendar/core/signals';

/**
 * The cart of a shop: each shop providing it has its own, and the components below it share it.
 */
export class CartService {
  /**
   * The products in the cart, in the order they were added: the state that changes is a signal.
   */
  public readonly items = signal<readonly string[]>([]);
  /**
   * How many products the cart holds.
   */
  public readonly count: Computed<number> = computed(() => this.items().length);

  /**
   * Adds a product to the cart.
   *
   * @param product - The product.
   */
  public add(product: string): void {
    this.items.update(items => items.concat(product));
  }
}
