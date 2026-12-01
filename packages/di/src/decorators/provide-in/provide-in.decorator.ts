import { defineRootClass } from '../../utils/injector/injector.utils';

/**
 * Declares where a class is created when no provider gives it: with `'root'`, the root creates it once per document,
 * the first time it is injected, without arguments. Its constructor and field initializers can call `inject()`. A
 * provider of a node or of the root (see `provideRoot`) still wins. Without decorators, call the decorator on the
 * class: `ProvideIn('root')(CartService)`.
 *
 * @param scope - `'root'`.
 * @returns The class decorator.
 *
 * @example
 * ```ts
 * \@ProvideIn('root')
 * class CartService {
 *   private readonly _api = inject(ApiClient);
 *   public readonly items = new Signal.State<Item[]>([]);
 * }
 * ```
 */
export function ProvideIn(scope: 'root'): (target: new () => unknown) => void {
  return target => {
    if (scope === 'root') {
      defineRootClass(target);
    }
  };
}
