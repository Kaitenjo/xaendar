import { computed, signal, untracked } from '@xaendar/reactivity';
import type { RowScrollOptions } from '../../types/row-scroll-options.type';
import type { RowScroller } from '../../types/row-scroller.type';
import type { VirtualRowsOptions } from '../../types/virtual-rows-options.type';
import { RowSizes } from '../row-sizes/row-sizes.model';

/**
 * The difference, in CSS pixels, below which a row kept its height: the heights the browser gives are rounded by the
 * place of the row.
 */
const MIN_DIFFERENCE = 0.1;

/**
 * How many heights of items no longer in the list are kept, besides one for each item, before they are given up.
 */
const SPARE_HEIGHTS = 1000;

/**
 * The part of a long list to render (see `virtualRows`): which items, the room of the others, and the heights measured.
 * It reads no DOM, so that the server renders the first rows with it: the element follows the scroll with `RowsViewport`.
 */
export class VirtualWindow<Item = unknown> {
  /**
   * The index of the first item rendered.
   */
  public readonly start = signal(0);
  /**
   * The index after the last item rendered, which may be past the end of the list.
   */
  public readonly end;
  /**
   * The items rendered.
   */
  public readonly rows;
  /**
   * Gives all the items, as the application holds them, read again only when the signals they come from change.
   */
  public readonly items: () => readonly Item[];
  /**
   * Whether the rows are measured.
   */
  public readonly measure: boolean;
  /**
   * Gives the text of an item, which `@@typeahead` searches, `undefined` when the list was given none.
   */
  public readonly text: ((item: Item) => string) | undefined;
  /**
   * How many rows are rendered around the ones in view.
   */
  public readonly overscan: number;
  /**
   * The height of a row not measured.
   */
  private readonly _size: number;
  /**
   * What tells an item from the others.
   */
  private readonly _track: (item: Item, index: number) => unknown;
  /**
   * The places of the rows, of the items last read.
   */
  private readonly _sizes: RowSizes;
  /**
   * The heights measured, by what tells each item from the others.
   */
  private _heights = new Map<unknown, number>();
  /**
   * The items the places are the ones of.
   */
  private _placed?: readonly Item[];
  /**
   * What scrolls to a row, while the list is shown.
   */
  private _scroller?: RowScroller | undefined;
  /**
   * The row to scroll to once the list is shown.
   */
  private _target?: [index: number, options: RowScrollOptions] | undefined;

  /**
   * Creates the window over the first items.
   *
   * @param items - Gives all the items.
   * @param options - How the rows are laid out.
   * @throws When the size is not a positive number.
   */
  public constructor(items: () => readonly Item[], { size, measure = false, track = item => item, overscan = 5, initial = 20, text }: VirtualRowsOptions<Item>) {
    if (!(size > 0 && Number.isFinite(size))) {
      throw new RangeError(`virtualRows needs the height of a row in pixels as "size", greater than 0: it is ${size}`);
    }

    this.items = computed(items);
    this.measure = measure;
    this.text = text;
    this.overscan = overscan;
    this.end = signal(initial);
    this.rows = computed(() => this.items().slice(this.start(), this.end()));
    this._size = size;
    this._track = track;
    this._sizes = new RowSizes(size);
  }

  /**
   * Gives the room of the rows not rendered, reading the signals it depends on.
   *
   * @returns The heights of the ones before and after the ones rendered.
   */
  public room(): { before: number, after: number } {
    const count = this.place(this.items()).length;
    return {
      before: this._sizes.offsetOf(Math.min(this.start(), count)),
      after: this._sizes.offsetOf(count) - this._sizes.offsetOf(Math.min(this.end(), count))
    };
  }

  /**
   * Places the rows of a list, unless they are already.
   *
   * @param items - All the items.
   * @returns The items.
   */
  public place(items: readonly Item[]): readonly Item[] {
    if (this._placed === items) {
      return items;
    }

    this._placed = items;
    this._sizes.reset(items.length);
    if (this._heights.size) {
      // Copied only when the ones of the items gone are given up
      const heights = this._heights.size > items.length + SPARE_HEIGHTS ? new Map<unknown, number>() : undefined;
      for (let i = 0; i < items.length; i++) {
        const key = this._track(items[i], i);
        const height = this._heights.get(key);
        if (height !== undefined) {
          heights?.set(key, height);
          this._sizes.add(i, height - this._size);
        }
      }

      if (heights) {
        this._heights = heights;
      }
    }

    return items;
  }

  /**
   * Tells an item of the list from the others.
   *
   * @param index - The index of the item.
   * @returns What identifies it, `undefined` out of the list.
   */
  public keyOf(index: number): unknown {
    const items = this.place(untracked(this.items));
    return index >= 0 && index < items.length ? this._track(items[index], index) : undefined;
  }

  /**
   * Gives the place of a row.
   *
   * @param index - The index of the item.
   * @returns The distance of its top from the one of the list.
   */
  public offsetOf(index: number): number {
    const count = this.place(untracked(this.items)).length;
    return this._sizes.offsetOf(Math.min(index, count));
  }

  /**
   * Finds the row an item is now at, once the items changed.
   *
   * @param item - The item, one of those before.
   * @param index - The index it had.
   * @returns The index, `-1` when it is no longer there.
   */
  public indexOf(item: Item, index: number): number {
    const key = this._track(item, index);
    return untracked(this.items).findIndex((other, i) => this._track(other, i) === key);
  }

  /**
   * Gives the places of some rows, to find how far they go as the items change ({@link shiftOf}).
   *
   * @param first - The index of the item of the first one.
   * @param last - The index of the item of the last one.
   * @returns The distances of their tops from the one of the list, by what identifies their items, in order: of the items
   * nothing tells from one another, the first one.
   */
  public placesOf(first: number, last: number): Map<unknown, number> {
    const items = this.place(untracked(this.items));
    const places = new Map<unknown, number>();
    for (let i = first; i <= last && i < items.length; i++) {
      const key = this._track(items[i], i);
      if (!places.has(key)) {
        places.set(key, this._sizes.offsetOf(i));
      }
    }

    return places;
  }

  /**
   * Tells how far some rows went as the items changed, by the first one of them still in the list. They are looked for from
   * where they were outwards: a log cut at one end moved them little, and of two lines alike the nearest is taken.
   *
   * @param places - The places they had, at least one.
   * @param index - The index the first one had.
   * @param added - How many items more the list has.
   * @returns The distance, `0` when none is left, or they are no longer in the same order: a sort leaves nothing to follow.
   */
  public shiftOf(places: ReadonlyMap<unknown, number>, index: number, added: number): number {
    const items = this.place(untracked(this.items));
    const [[key, place]] = places;
    // Changed on one side of them alone, the first one is found at once
    const same = [index, index + added].find(i => this.keyOf(i) === key);
    if (same !== undefined) {
      return this._sizes.offsetOf(same) - place;
    }

    const from = Math.min(index, items.length - 1);
    const found = new Map<unknown, number>();
    for (let step = 0; step < items.length * 2 && found.size < places.size; step++) {
      // The item at the index, then one before it and one after it, further at each step
      const i = from + (step % 2 ? -(step + 1) : step) / 2;
      if (i >= 0 && i < items.length) {
        const key = this._track(items[i], i);
        if (places.has(key) && !found.has(key)) {
          found.set(key, i);
        }
      }
    }

    let shift: number | undefined;
    let previous = -1;
    for (const [key, place] of places) {
      const i = found.get(key);
      if (i !== undefined) {
        if (i < previous) {
          return 0;
        }

        shift ??= this._sizes.offsetOf(i) - place;
        previous = i;
      }
    }

    return shift ?? 0;
  }

  /**
   * Finds the row at a place.
   *
   * @param offset - The distance from the top of the list.
   * @returns The index of its item.
   */
  public indexAt(offset: number): number {
    this.place(untracked(this.items));
    return this._sizes.indexAt(offset);
  }

  /**
   * Finds the first row measured already among some.
   *
   * @param index - The index of the item of the first one.
   * @param end - The index after the item of the last one.
   * @returns The index of its item, the one of the first row when none is.
   */
  public firstMeasured(index: number, end: number): number {
    for (let i = index; i < end; i++) {
      if (this._heights.has(this.keyOf(i))) {
        return i;
      }
    }

    return index;
  }

  /**
   * Keeps the height measured of a row.
   *
   * @param index - The index of the item.
   * @param height - The height, the gap after the row included.
   * @returns `true` when it was another one.
   */
  public setHeight(index: number, height: number): boolean {
    const key = this.keyOf(index);
    const known = this._heights.get(key);
    const difference = height - (known ?? this._size);
    const changed = Math.abs(difference) >= MIN_DIFFERENCE;
    if (changed || known === undefined) {
      this._heights.set(key, height);
    }

    if (!changed) {
      return false;
    }

    this._sizes.add(index, difference);
    return true;
  }

  /**
   * Renders the rows in view, and the ones around them.
   *
   * @param first - The index of the first one in view.
   * @param last - The index of the last one in view.
   * @returns `true` when other rows were rendered.
   */
  public show(first: number, last: number): boolean {
    const start = Math.max(0, first - this.overscan);
    const end = last + 1 + this.overscan;
    if (start === untracked(this.start) && end === untracked(this.end)) {
      return false;
    }

    this.start.set(start);
    this.end.set(end);
    return true;
  }

  /**
   * Gives what scrolls to a row, once the list is shown: the row asked for meanwhile is scrolled to.
   *
   * @param scroller - What scrolls to a row, `undefined` once the list is no longer shown.
   */
  public attach(scroller: RowScroller | undefined): void {
    this._scroller = scroller;
    if (scroller && this._target) {
      const [index, options] = this._target;
      this._target = undefined;
      scroller.scrollTo(index, options);
    }
  }

  /**
   * Scrolls to a row, as soon as the list is shown.
   *
   * @param index - The index of the item.
   * @param options - Where the row is brought and how.
   */
  public scrollTo(index: number, options: RowScrollOptions): void {
    if (this._scroller) {
      this._scroller.scrollTo(index, options);
    } else {
      this._target = [index, options];
    }
  }
}
