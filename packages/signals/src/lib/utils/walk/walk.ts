import type { SmallSet, SmallSetItem } from '@xaendar/common';

/**
 * Visits the items of a `SmallSet`, and the ones of the set each visit gives, depth-first and in their order: a change
 * going up through the sinks of a Signal, or down through its sources. As `forEachSettled` does, the exception of a visit
 * does not stop the next ones: the first one is thrown once every item is visited.
 *
 * N.B. Deliberate: a loop with the items left to visit in an array, never a visit calling the next one: a chain of
 * Computed is as long as the data of a user (the running total of a list), and a stack overflow halfway left the values
 * after it wrong for good. An item alone with nothing under it, as the Watcher of an effect, is visited without the array.
 *
 * @template Item - The type of the items.
 * @param set - The `SmallSet`.
 * @param visit - The visit, a function declared once, never a closure created for it. It returns the set to visit next,
 * before the items that follow, nothing to go no further. It must not change the sets visited.
 * @throws The first exception a visit threw.
 */
export function walk<Item extends SmallSetItem>(set: SmallSet<Item>, visit: (item: Item) => SmallSet<Item> | undefined): void {
  let next: SmallSet<Item> | undefined = set;
  if (!Array.isArray(next) && !(next instanceof Set)) {
    // Alone, it leaves none to visit when it throws
    next = visit(next);
    if (!next) {
      return;
    }
  }

  const left = new Array<Item>();
  let failed = false;
  let error: unknown;
  do {
    if (Array.isArray(next) || next instanceof Set) {
      // From the last one, as they are taken from the end
      const items: Item[] = Array.isArray(next) ? next : Array.from(next);
      for (let i = items.length - 1; i >= 0; i--) {
        left.push(items[i]);
      }
    } else if (next) {
      left.push(next);
    }

    const item = left.pop();
    next = undefined;
    if (item) {
      try {
        next = visit(item);
      } catch (err) {
        if (!failed) {
          failed = true;
          error = err;
        }
      }
    }
  } while (next || left.length);

  if (failed) {
    throw error;
  }
}
