import { ProvideIn } from '@xaendar/di';

/**
 * The products every shop sells: created once by the root of the page, the first time a shop injects it.
 */
@ProvideIn('root')
export class CatalogService {
  /**
   * The names of the products.
   */
  public readonly products: readonly string[] = ['Tea', 'Coffee', 'Cocoa'];
}
