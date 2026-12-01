import type { InjectableOptions } from '../../types/injectable-options.type';
import { defineRootClass } from '../../utils/injector/injector.utils';

/**
 * Declares a class the root creates when no provider gives it, with `root: true`: once per document, the first time it
 * is injected, without arguments. Its constructor and field initializers can call `inject()`. A provider of a node or
 * of the root (see `provideRoot`) still wins. Without decorators, call the decorator on the class:
 * `Injectable({ root: true })(CartService)`.
 *
 * @param options - `root: true`.
 * @returns The class decorator.
 *
 * @example
 * ```ts
 * \@Injectable({ root: true })
 * class CartService {
 *   private readonly _api = inject(ApiClient);
 *   public readonly items = new Signal.State<Item[]>([]);
 * }
 * ```
 */
export function Injectable(options: InjectableOptions): (target: new () => unknown) => void {
  return target => {
    if (options.root) {
      defineRootClass(target);
    }
  };
}
