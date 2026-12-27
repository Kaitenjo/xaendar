import { VirtualWindow } from '../../models/virtual-window/virtual-window.model';
import type { VirtualRowsOptions } from '../../types/virtual-rows-options.type';
import type { VirtualRows } from '../../types/virtual-rows.type';

/**
 * Renders only the rows in view of a list of thousands of items: the `@for` iterates what it returns instead of the items,
 * and `@@virtualRows`, on the element holding the rows, makes them follow the scroll, keeping the room of the others.
 *
 * The rows are one below the other, each one a single element, all as high as `size`, or, with `measure`, each one as
 * high as it turns out to be. A list of a few hundred rows needs none of this: `content-visibility: auto` in its
 * stylesheet already has the browser skip the ones out of view, which stay in the page and are found by its search.
 *
 * @example
 * ```ts
 * public readonly users = signal<readonly User[]>([]);
 * public readonly rows = virtualRows(() => this.users(), { size: 40 });
 * // template:
 * // <ul @@virtualRows(rows="{rows}")>
 * //   @for (user of rows(); track user.id) { <li>{ user.name }</li> }
 * // </ul>
 * ```
 *
 * @template Item - The type of an item.
 * @param items - Gives all the items, reading the signals they depend on.
 * @param options - The height of a row, whether the rows are measured, how many are rendered around the ones in view.
 * @returns The items to render, as a signal, which scroll to a row too.
 * @throws When the size is not a positive number.
 */
export function virtualRows<Item>(items: () => readonly Item[], options: VirtualRowsOptions<Item>): VirtualRows<Item> {
  const window = new VirtualWindow(items, options);
  return Object.assign(() => window.rows(), {
    start: () => window.start(),
    total: () => window.items().length,
    scrollTo: (index: number, scroll = {}) => window.scrollTo(index, scroll),
    _window: window as unknown as VirtualWindow
  } satisfies Pick<VirtualRows<Item>, 'start' | 'total' | 'scrollTo' | '_window'>);
}
