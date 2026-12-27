import type { SmallSet, SmallSetItem } from '@xaendar/common';

/**
 * Visits the items of a `SmallSet`, and the ones of the set each visit gives, depth-first and in their order: a change
 * going up through the sinks of a Signal, or down through its sources. The exception of a visit does not stop the next
 * ones: the first one is thrown once every item is visited. A `notify` or an `unwatched` callback throwing halfway left the
 * next sinks with their old value, or a Computed `~computing~` for good.
 *
 * N.B. Deliberate: a loop keeping the sets left halfway in an array, never a visit calling the next one: a chain of
 * Computed is as long as the data of a user (the running total of a list), and a stack overflow halfway left the values
 * after it wrong for good. Items each alone in their set, as a Computed read by one effect and its Watcher, are visited
 * without allocating.
 *
 * @template Item - The type of the items.
 * @param set - The `SmallSet`.
 * @param visit - The visit, a function declared once, never a closure created for it, given the item and what holds the
 * set it is in. It returns the set of the item to visit next, before the items that follow, nothing to go no further. It
 * must not change the sets visited.
 * @param owner - What holds the set.
 * @throws The first exception a visit threw.
 */
export function walk<Item extends SmallSetItem>(set: SmallSet<Item>, visit: (item: Item, owner: object) => SmallSet<Item> | undefined, owner: object): void {
  let next: SmallSet<Item> | undefined = set;
  while (!Array.isArray(next) && !(next instanceof Set)) {
    // Alone, it leaves none to visit when its visit throws
    const item: Item = next;
    next = visit(item, owner);
    if (!next) {
      return;
    }

    owner = item;
  }

  // The items being visited, the place reached and what holds them
  let items = Array.isArray(next) ? next : Array.from(next);
  let place = 0;
  let holder = owner;
  // The ones left halfway to visit the ones under an item
  let left: { items: Item[]; place: number; holder: object }[] | undefined;
  next = undefined;
  let failed = false;
  let error: unknown;

  for (;;) {
    let item: Item;
    if (!next) {
      if (place === items.length) {
        const level = left?.pop();
        if (!level) {
          break;
        }

        ({ items, place, holder } = level);
      }

      item = items[place++];
      owner = holder;
    } else if (Array.isArray(next) || next instanceof Set) {
      if (place < items.length) {
        left ??= [];
        left.push({ items, place, holder });
      }

      items = Array.isArray(next) ? next : Array.from(next);
      place = 0;
      holder = owner;
      next = undefined;
      continue;
    } else {
      item = next;
    }

    next = undefined;
    try {
      next = visit(item, owner);
    } catch (err) {
      if (!failed) {
        failed = true;
        error = err;
      }
    }
    owner = item;
  }

  if (failed) {
    throw error;
  }
}
