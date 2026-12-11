import type { SmallSet, SmallSetItem } from '@xaendar/common';

/**
 * Visits every item of a `SmallSet`, as `forEachInSmallSet` does, but the exception of a visit does not stop the next
 * ones: the first one is thrown once every item is visited. A change propagates through the sinks of a Signal and a
 * Computed leaves the sources it no longer reads with it: a `notify` or an `unwatched` callback throwing halfway left the
 * next sinks with their old value, or a Computed `~computing~` for good. The visit must not change the set it visits
 * (see `forEachInSmallSet`): it changes the sets of other nodes.
 *
 * @template T - The type of the items.
 * @template Argument - What the visit receives besides the item.
 * @param set - The `SmallSet`.
 * @param visit - The visit, a function declared once, never a closure created for it.
 * @param argument - What the visit receives besides the item.
 * @throws The first exception a visit threw.
 */
export function forEachSettled<T extends SmallSetItem, Argument>(set: SmallSet<T>, visit: (item: T, argument: Argument) => void, argument: Argument): void {
  if (!Array.isArray(set) && !(set instanceof Set)) {
    visit(set as T, argument);
    return;
  }

  let failed = false;
  let error: unknown;
  for (const item of set as Iterable<T>) {
    try {
      visit(item, argument);
    } catch (err) {
      if (!failed) {
        failed = true;
        error = err;
      }
    }
  }

  if (failed) {
    throw error;
  }
}
