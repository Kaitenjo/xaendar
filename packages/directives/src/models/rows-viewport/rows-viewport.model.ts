import { _DEV_MODE } from '@xaendar/core';
import { membersOf, readActiveElement } from '@xaendar/internals/dom';
import type { RowList } from '../../types/row-list.type';
import type { RowScrollOptions } from '../../types/row-scroll-options.type';
import type { RowScroller } from '../../types/row-scroller.type';
import { ROW_LISTS } from '../../utils/row-list/row-list.utils';
import { adoptSpacerSheet } from '../../utils/rows-spacer/rows-spacer.utils';
import { findScroller } from '../../utils/scroller/scroller.utils';
import type { RovingFocus } from '../roving-focus/roving-focus.model';
import type { VirtualWindow } from '../virtual-window/virtual-window.model';

/**
 * The rows in view, kept from one change of the items to the next.
 */
type Anchor = {
  /**
   * The items they are of.
   */
  readonly items: readonly unknown[];
  /**
   * The index of the first one.
   */
  readonly index: number;
  /**
   * The place of each one, by what identifies its item, in order.
   */
  readonly places: ReadonlyMap<unknown, number>;
  /**
   * How far the view was from the top of the first row of the list.
   */
  readonly scrolled: number;
};

/**
 * The row a list was asked to scroll to.
 */
type RowTarget = {
  readonly index: number;
  readonly options: RowScrollOptions;
  /**
   * What identifies the item the list was scrolled to.
   */
  key?: unknown;
  /**
   * The scroll the row was reached at, `undefined` until it is.
   */
  top?: number;
  /**
   * What waits for the row to be rendered: given to the change of rows the scroll makes, and dropped when it makes none.
   */
  done?: (() => void) | undefined;
};

/**
 * What held the focus in a row gone out of view.
 */
type LeftElement = {
  /**
   * The element, no longer in the page.
   */
  readonly element: HTMLElement;
  /**
   * The index of the row it was in.
   */
  readonly row: number;
  /**
   * Whether its item was removed, another one having taken its place.
   */
  readonly isReplaced?: boolean;
};

/**
 * The lists already reported for having no `text` to search.
 */
const REPORTED = new WeakSet<Element>();

/**
 * Follows the scroll of a long list, rendering the rows in view (see `VirtualRowsDirective`), and keeps them where they
 * are when what is above them changes: the heights measured of rows shown for the first time, items added or removed.
 *
 * The rows change in the `scroll` event, which the browser dispatches before it paints, and are measured in the microtask
 * after they are rendered: the layout this has the browser compute is the one it paints.
 *
 * `@@rovingFocus` finds it in `ROW_LISTS` and has it bring the focus to the rows not rendered: the row is scrolled to, and
 * takes the focus as soon as it is rendered.
 */
export class RowsViewport implements RowScroller, RowList {
  /**
   * The element holding the rows.
   */
  private readonly _element: HTMLElement;
  /**
   * The part of the list rendered.
   */
  private _window?: VirtualWindow;
  /**
   * What scrolls, `undefined` while the list is not followed: the element, one around it, or the one of the page.
   */
  private _scroller?: Element | undefined;
  /**
   * Whether the page scrolls.
   */
  private _page = false;
  /**
   * How far the place of the first row of the list is from the edge of the element: its border and its padding.
   */
  private _inset = 0;
  /**
   * The height of the view at the last refresh, `0` while the list is not laid out.
   */
  private _height = 0;
  /**
   * Tells the changes of the height of the view, and of the rows with `measure`.
   */
  private _observer?: ResizeObserver;
  /**
   * The rows observed.
   */
  private readonly _observed = new Set<Element>();
  /**
   * The next frame, where the rows rendered are observed ({@link _nextFrame}), `0` for none.
   */
  private _frame = 0;
  /**
   * Whether the next frame has to render the rows in view.
   */
  private _stale = false;
  /**
   * Whether a refresh is queued.
   */
  private _queued = false;
  /**
   * The rows in view, at the last refresh or since a height measured.
   */
  private _anchor?: Anchor | undefined;
  /**
   * The row scrolled to: with `measure` it is kept where it was brought until the user scrolls, while the rows around it
   * are measured or change height, as the images of a chat do once loaded.
   */
  private _target?: RowTarget | undefined;
  /**
   * What the element took the focus from, where the arrows go on from ({@link resume}).
   */
  private _left?: LeftElement | undefined;
  /**
   * What held the focus as the items changed, until their rows are rendered.
   */
  private _held?: LeftElement | undefined;

  /**
   * Creates what follows a list, which waits for its rows ({@link follow}).
   *
   * @param element - The element holding the rows.
   */
  public constructor(element: HTMLElement) {
    this._element = element;
    ROW_LISTS.set(element, this);
  }

  /**
   * Follows a list, whose items may have changed since the last time.
   *
   * @param window - The part of the list rendered.
   */
  public follow(window: VirtualWindow): void {
    // Before the `@for` renders the new items, which may remove the row holding the focus
    const element = this._window && this._focused();
    this._held = element ? this._follow({ element, row: this._rowOf(element) }, window) : undefined;
    this._left &&= this._follow(this._left, window);
    if (this._window !== window) {
      this._window?.attach(undefined);
      this._window = window;
      this._anchor = this._target = this._left = undefined;
      // Attached again to the new list by the refresh
      this.release();
    }

    this.refresh();
  }

  /**
   * Finds where the item of a row is after the items changed.
   *
   * @param left - What held the focus, and its row before the change.
   * @param window - The part of the list rendered.
   * @returns The same, with its row now: the same place when the item was removed.
   */
  private _follow(left: LeftElement, window: VirtualWindow): LeftElement {
    const items = this._anchor?.items;
    if (window !== this._window || !items || left.row >= items.length || items === window.items()) {
      return left;
    }

    const row = window.indexOf(items[left.row], left.row);
    return row < 0 ? { ...left, isReplaced: true } : { ...left, row };
  }

  /**
   * Renders the rows in view once the changes being made are rendered.
   */
  public refresh(): void {
    if (!this._queued) {
      this._queued = true;
      queueMicrotask(() => {
        this._queued = false;
        const held = this._held;
        this._held = undefined;
        if (this._window && membersOf(this._element).isConnected) {
          this._takeFocus(held);
          this._listen(this._window);
          this._update();
        }
      });
    }
  }

  /**
   * Stops following the scroll, until the next refresh.
   */
  public release(): void {
    if (this._scroller) {
      this._window!.attach(undefined);
      membersOf(this._page ? document : this._scroller).removeEventListener('scroll', this);
      removeEventListener('resize', this);
      this._observer!.disconnect();
      this._observed.clear();
      cancelAnimationFrame(this._frame);
      this._frame = 0;
      this._scroller = undefined;
    }
  }

  /**
   * Stops following the list for good.
   */
  public destroy(): void {
    this.release();
    ROW_LISTS.delete(this._element);
  }

  /**
   * Renders the rows in view as the list scrolls, or as the window changes size.
   *
   * @param event - The event, a `scroll` or a `resize`.
   */
  public handleEvent({ type }: Event): void {
    // Not a scroll of its own: the user goes elsewhere
    if (type === 'scroll' && this._target && this._target.top !== membersOf(this._scroller!).scrollTop) {
      this._target = undefined;
    }

    if (type === 'resize') {
      this._listen(this._window!);
    }

    this._update();
  }

  /**
   * Scrolls to a row once the changes being made are rendered, such as the item just added, and the list is laid out.
   *
   * @param index - The index of the item.
   * @param options - Where the row is brought and how.
   */
  public scrollTo(index: number, options: RowScrollOptions): void {
    this._target = { index, options };
    this.refresh();
  }

  /**
   * Keeps in view the row of an item about to take the focus: with `measure`, the rows around it may not be measured yet,
   * and the row scrolled to before is no longer the one to keep.
   *
   * @param item - The item.
   */
  public keep(item: HTMLElement): void {
    const row = this._rowOf(item);
    if (row >= 0 && this._height && this._window!.measure) {
      this.scrollTo(row, { block: 'nearest' });
    }
  }

  /**
   * Moves the focus to the first row not rendered the way the key goes, or, when the key enters the rows (`Home`, `End`, the
   * other end with `wrap`, a header), to the one at that end.
   *
   * @param group - The group whose focus moves.
   * @param target - The item the focus leaves, `undefined` when the key goes to an end of the group from anywhere.
   * @param next - The item found among the ones rendered, the target itself after going round all of them, `undefined` for
   *   none.
   * @param step - `1` forward, `-1` backward.
   * @param isColumn - Whether the focus stays in the column.
   * @returns `false` when no row is missing before the item found, or the list is not laid out (a DOM of tests), which
   *   never renders other rows.
   */
  public reach(group: RovingFocus, target: HTMLElement | undefined, next: HTMLElement | undefined, step: number, isColumn: boolean): boolean {
    const from = target ? this._rowOf(target) : -1;
    const to = next ? this._rowOf(next) : -1;
    // Going round, the item found may be in the same row: before the target, or in the column after
    const isOnward = from >= 0 && to >= 0 && next !== target && (isColumn ? (to - from) * step > 0 : isAfter(target!, next!) === step > 0);
    if (!this._height || isOnward) {
      return false;
    }

    const end = to < 0 ? -1 : step > 0 ? 0 : this._window!.items().length - 1;
    const beyond = from < 0 ? -1 : this._beyond(step);
    const row = beyond < 0 ? end : beyond;
    if (row < 0 || this._isRendered(row)) {
      return false;
    }

    const column = isColumn ? group.columnOf(beyond < 0 ? next! : target!) : undefined;
    this._seek(group, row, step, column, end < 0 ? from : end);
    return true;
  }

  /**
   * Moves the focus for a key pressed on the list, which took it from a row gone out of view: that row is rendered again,
   * and the key moves from it, as in a `<select>` showing its options. When its item was removed, the arrows go to the ones
   * that were beside it. A key the group does not handle is left to the browser.
   *
   * @param group - The group whose focus moves.
   * @param event - The `keydown`.
   */
  public resume(group: RovingFocus, event: KeyboardEvent): void {
    const left = this._left;
    if (!left || !group.stepOf(event, left.element)) {
      return;
    }

    event.preventDefault();
    const end = this._window!.items().length - 1;
    const row = Math.min(left.row, end);
    const column = group.columnOf(left.element);
    this._reveal(row, () => {
      const item = this._itemFrom(group, row, 1, column);
      // The item now in the place of the one removed is the next one, or the previous one past the end of the list
      if (item && left.isReplaced && event.key === (left.row > end ? 'ArrowUp' : 'ArrowDown')) {
        group.focus(item);
      } else if (item) {
        group.move(event, item);
      }
    });
  }

  /**
   * Moves the focus to the first item whose text, given by the option `text` of `virtualRows`, is the one searched, going
   * round all the items, rendered or not.
   *
   * @param group - The group whose focus moves.
   * @param target - The item holding the focus, or the list, which took it from a row gone out of view.
   * @param skip - `1` to start from the item after it, `0` from the item itself.
   * @param isMatch - Tells whether a text is the one searched.
   * @returns `false` when the list has no `text`, or is not laid out (a DOM of tests), which never renders other rows.
   */
  public search(group: RovingFocus, target: HTMLElement, skip: number, isMatch: (text: string) => boolean): boolean {
    if (!this._height) {
      return false;
    }

    if (!this._window!.text) {
      if (_DEV_MODE && !REPORTED.has(this._element) && (this._beyond(1) >= 0 || this._beyond(-1) >= 0)) {
        REPORTED.add(this._element);
        console.warn('@@typeahead finds only the rows rendered of this list: give virtualRows the text of an item, as "text: user => user.name"', this._element);
      }

      return false;
    }

    this._searchFrom(group, target === this._element ? this._left : { element: target, row: this._rowOf(target) }, skip, isMatch);
    return true;
  }

  /**
   * Gives the focus to the first item whose text is the one searched, passing over the ones not available: only their row,
   * once rendered, tells it.
   *
   * @param group - The group whose focus moves.
   * @param origin - The item the search starts from, `undefined` for the first one of the list.
   * @param offset - How many rows after it to start from.
   * @param isMatch - Tells whether a text is the one searched.
   */
  private _searchFrom(group: RovingFocus, origin: LeftElement | undefined, offset: number, isMatch: (text: string) => boolean): void {
    const { items: read, text } = this._window!;
    const items = read();
    const column = origin && group.columnOf(origin.element);
    // The item it starts from comes last too: the only one with its text keeps the focus
    for (let i = offset; items.length && i <= items.length; i++) {
      const row = ((origin?.row ?? 0) + i) % items.length;
      if (isMatch(text!(items[row]))) {
        this._reveal(row, () => {
          const item = this._itemFrom(group, row, 1, column);
          if (item && this._rowOf(item) === row) {
            group.focus(item);
          } else {
            this._searchFrom(group, origin, i + 1, isMatch);
          }
        });
        return;
      }
    }

    // Rows were scrolled to, and none took the focus
    if (origin && offset > 1) {
      this._seek(group, origin.row, 1, column, -1);
    }
  }

  /**
   * Gives the focus to the first item available from a row on, rendering the rows after it while the ones rendered hold
   * none, as a long run of disabled options.
   *
   * @param group - The group whose focus moves.
   * @param row - The index of the row.
   * @param step - `1` forward, `-1` backward.
   * @param column - The column to stay in, `undefined` for any.
   * @param otherwise - The row to look from once none is left: the other end of the list, or the row the focus leaves.
   *   `-1` for none.
   */
  private _seek(group: RovingFocus, row: number, step: number, column: number | undefined, otherwise: number): void {
    this._reveal(row, () => {
      const item = this._itemFrom(group, row, step, column);
      const beyond = this._beyond(step);
      if (item) {
        group.focus(item);
      } else if (beyond >= 0) {
        this._seek(group, beyond, step, column, otherwise);
      } else if (otherwise >= 0) {
        this._seek(group, otherwise, step, column, -1);
      }
    });
  }

  /**
   * Gives the first item available from a row on, among the rows rendered.
   *
   * @param group - The group of the items.
   * @param row - The index of the row.
   * @param step - `1` forward, `-1` backward.
   * @param column - The column preferred, `undefined` for any.
   * @returns The item, `undefined` when there is none.
   */
  private _itemFrom(group: RovingFocus, row: number, step: number, column: number | undefined): HTMLElement | undefined {
    const items = group.items().filter(item => {
      const index = this._rowOf(item);
      return index >= 0 && (index - row) * step >= 0;
    });
    const ordered = step > 0 ? items : items.reverse();
    return ordered.find(item => column === undefined || group.columnOf(item) === column) ?? ordered[0];
  }

  /**
   * Runs something once a row is rendered, scrolling to it when it is not.
   *
   * @param index - The index of the row.
   * @param done - What to run.
   */
  private _reveal(index: number, done: () => void): void {
    if (this._isRendered(index)) {
      done();
    } else {
      this._target = { index, options: { block: 'nearest' }, done };
      this.refresh();
    }
  }

  /**
   * Tells whether a row is rendered.
   *
   * @param index - The index of the row.
   * @returns `true` when it is.
   */
  private _isRendered(index: number): boolean {
    const row = index - this._window!.start();
    return row >= 0 && row < membersOf(this._element).children.length;
  }

  /**
   * Gives the first row not rendered past an end of the ones rendered.
   *
   * @param step - `1` for the row after them, `-1` for the one before.
   * @returns The index of the row, `-1` when the list ends there.
   */
  private _beyond(step: number): number {
    const start = this._window!.start();
    const row = step > 0 ? start + membersOf(this._element).children.length : start - 1;
    return row < this._window!.items().length ? row : -1;
  }

  /**
   * Gives the row an element is in.
   *
   * @param element - The element.
   * @returns The index of the row, `-1` for an element in none of the list.
   */
  private _rowOf(element: HTMLElement): number {
    const row = Array.from(membersOf(this._element).children).findIndex(row => membersOf(row).contains(element));
    return row < 0 ? row : this._window!.start() + row;
  }

  /**
   * Listens to what scrolls, once the list is in the document. It is looked for again each time the items or the view
   * change: an element around the list may have grown with it, leaving the scroll to the one above.
   *
   * @param window - The part of the list rendered.
   */
  private _listen(window: VirtualWindow): void {
    // Before: the room of the rows not rendered tells what grew with the list
    adoptSpacerSheet(this._element);
    const found = findScroller(this._element);
    const scroller = found ?? document.documentElement;
    if (scroller === this._scroller) {
      return;
    }

    this.release();
    this._page = !found;
    this._scroller = scroller;
    membersOf(this._page ? document : this._scroller).addEventListener('scroll', this, { passive: true });
    addEventListener('resize', this);
    this._observer ??= new ResizeObserver(() => this._resize());
    this._observer.observe(this._element);
    this._observer.observe(this._scroller);
    this._readInset();
    window.attach(this);
  }

  /**
   * Measures the rows again as the view or a row changes size, and renders the ones in view in the next frame.
   *
   * N.B. Deliberate: rows rendered here, while the browser tells the changes of size, would be told late, with an error
   * (`ResizeObserver loop completed with undelivered notifications`). The rows in view keep their place at once, and so
   * does the one scrolled to.
   */
  private _resize(): void {
    if (this._scroller) {
      this._readInset();
      const height = this._readHeight();
      const measured = this._measure();
      if (measured || height !== this._height) {
        this._stale = true;
        this._requestFrame();
        if (height && this._target?.top !== undefined) {
          this._height = height;
          this._aim(this._window!);
        }

        // The items may change before the next frame
        if (measured) {
          this._readAnchor(this._window!);
        }
      }
    }
  }

  /**
   * Renders the rows in view.
   */
  private _update(): void {
    const window = this._window!;
    this._height = this._readHeight();
    // A list not laid out (a tab not shown, a DOM of tests) keeps the rows it has
    if (!this._height) {
      return;
    }

    const done = this._target?.done;
    if (done) {
      this._target!.done = undefined;
    }

    if (!this._aim(window)) {
      this._keepAnchor(window);
    }

    const { first, last } = this._readAnchor(window);
    const element = this._focused();
    const focused = element ? { element, row: this._rowOf(element) } : undefined;
    if (focused) {
      this._left = undefined;
    }

    if (window.show(first, last)) {
      queueMicrotask(() => this._rendered(focused, done));
    }
  }

  /**
   * Reads which rows are in view, and keeps their places for when the items change ({@link _keepAnchor}).
   *
   * @param window - The part of the list rendered.
   * @returns The indexes of the items of the first one and of the last one.
   */
  private _readAnchor(window: VirtualWindow): { first: number, last: number } {
    const scrolled = this._scrolled();
    const first = window.indexAt(scrolled);
    const last = window.indexAt(scrolled + this._height);
    this._anchor = { items: window.items(), index: first, places: window.placesOf(first, last), scrolled };
    return { first, last };
  }

  /**
   * Gives the element of a row holding the focus.
   *
   * @returns The element, `null` when none does.
   */
  private _focused(): HTMLElement | null {
    const members = membersOf(this._element);
    const active = readActiveElement(members.getRootNode());
    return active !== this._element && members.contains(active) ? active as HTMLElement : null;
  }

  /**
   * Measures the rows just rendered, and takes the focus of the one gone, unless what waited for them gives it to another
   * row: a screen reader then tells that row alone.
   *
   * @param focused - The element that held the focus and its row, `undefined` for none.
   * @param done - What waited for the rows.
   */
  private _rendered(focused: LeftElement | undefined, done: (() => void) | undefined): void {
    done?.();
    this._takeFocus(focused);
    if (this._scroller && this._measure()) {
      this._update();
    }
  }

  /**
   * Gives the list the focus of a row gone, which would else go back to the top of the page, unless something took it.
   *
   * @param left - The element that held the focus and its row, `undefined` for none.
   */
  private _takeFocus(left: LeftElement | undefined): void {
    const members = membersOf(this._element);
    if (left && !members.contains(left.element) && isFocusLost()) {
      this._left = left;
      if (!members.hasAttribute('tabindex')) {
        members.setAttribute('tabindex', '-1');
      }

      members.focus({ preventScroll: true });
    }
  }

  /**
   * Keeps the heights of the rows rendered, with `measure`, and the rows in view where they are.
   *
   * @returns `true` when a height changed, which may bring other rows into view.
   */
  private _measure(): boolean {
    const window = this._window!;
    const rows = membersOf(this._element).children;
    const start = window.start();
    if (!window.measure || rows.length !== Math.min(window.end(), window.items().length) - start) {
      return false;
    }

    this._requestFrame();
    const boxes = Array.from(rows, row => membersOf(row).getBoundingClientRect());
    const scrolled = this._scrolled();
    // The rows shown for the first time above the ones in view until now push them by the heights they turn out to have
    const kept = window.firstMeasured(window.indexAt(scrolled), start + rows.length);
    const offset = window.offsetOf(kept);
    let changed = false;
    let gap = 0;
    for (let i = 0; i < boxes.length; i++) {
      const { bottom, height } = boxes[i];
      gap = i + 1 < boxes.length ? boxes[i + 1].top - bottom : gap;
      // A row without a box (`display: none` somewhere around it) says nothing of its height
      if (height > 0) {
        changed = window.setHeight(start + i, height + gap) || changed;
      }
    }

    // The row scrolled to is brought to its place again by what called this
    if (changed && !this._target && scrolled > 0) {
      this._scrollBy(window.offsetOf(kept) - offset);
    }

    return changed;
  }

  /**
   * Has {@link _nextFrame} called.
   */
  private _requestFrame(): void {
    this._frame ||= requestAnimationFrame(() => this._nextFrame());
  }

  /**
   * Renders the rows in view when what changed size asked for it, and with `measure` observes the rows rendered, and no
   * longer the ones gone: a row observed while the browser tells the changes of size of the others would be told late too.
   */
  private _nextFrame(): void {
    this._frame = 0;
    if (this._stale) {
      this._stale = false;
      this._listen(this._window!);
      this._update();
    }

    if (this._window!.measure) {
      this._observeRows();
    }
  }

  /**
   * Observes the rows rendered, and no longer the ones gone.
   */
  private _observeRows(): void {
    for (const row of this._observed) {
      if (membersOf(row).parentNode !== this._element) {
        this._observer!.unobserve(row);
        this._observed.delete(row);
      }
    }

    for (const row of membersOf(this._element).children) {
      if (!this._observed.has(row)) {
        this._observer!.observe(row);
        this._observed.add(row);
      }
    }
  }

  /**
   * Keeps the rows in view where they are when the items above them change, as the browser does for a list rendered whole.
   * At the top of the list the new items are shown.
   *
   * @param window - The part of the list rendered.
   */
  private _keepAnchor(window: VirtualWindow): void {
    const anchor = this._anchor;
    const items = window.items();
    if (!anchor?.places.size || anchor.items === items) {
      return;
    }

    const scrolled = this._scrolled();
    if (scrolled > 0) {
      // A list now shorter than its scroll was brought to its end by the browser: the distance counts from where it was
      const { scrollHeight, scrollTop } = membersOf(this._scroller!);
      const lost = scrollTop + this._height >= scrollHeight - 1 ? Math.max(0, anchor.scrolled - scrolled) : 0;
      this._scrollBy(window.shiftOf(anchor.places, anchor.index, items.length - anchor.items.length) + lost);
    }
  }

  /**
   * Brings the row scrolled to where it was asked for, if any, unless the items changed under it.
   *
   * @param window - The part of the list rendered.
   * @returns `true` when there is one.
   */
  private _aim(window: VirtualWindow): boolean {
    const target = this._target;
    if (!target) {
      return false;
    }

    const index = Math.max(0, Math.min(target.index, window.items().length - 1));
    const key = window.keyOf(index);
    const aimed = target.top === undefined || target.key === key;
    if (aimed) {
      this._scrollToRow(window, index, target.options);
      target.key = key;
      target.top = membersOf(this._scroller!).scrollTop;
    }

    // Exact heights leave nothing to bring it back from
    if (!aimed || !window.measure) {
      this._target = undefined;
    }

    return aimed;
  }

  /**
   * Brings a row to an edge of the view.
   *
   * @param window - The part of the list rendered.
   * @param row - The index of the item.
   * @param options - Where the row is brought and how.
   */
  private _scrollToRow(window: VirtualWindow, row: number, { block = 'start', behavior }: RowScrollOptions): void {
    const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(this._scroller!);
    const scrolled = this._scrolled();
    const toStart = window.offsetOf(row) - scrolled - (Number.parseFloat(scrollPaddingTop) || 0);
    const toEnd = window.offsetOf(row + 1) - scrolled - this._height + (Number.parseFloat(scrollPaddingBottom) || 0);
    const distances = { start: toStart, end: toEnd, center: (toStart + toEnd) / 2, nearest: toStart < 0 ? toStart : Math.max(0, Math.min(toStart, toEnd)) };
    this._scrollBy(distances[block], window.measure ? undefined : behavior);
  }

  /**
   * Scrolls the list.
   *
   * @param top - How far, in CSS pixels.
   * @param behavior - How it gets there: at once by default, whatever its `scroll-behavior`.
   */
  private _scrollBy(top: number, behavior: ScrollBehavior = 'instant'): void {
    if (top) {
      membersOf(this._scroller!).scrollBy({ top, behavior });
    }
  }

  /**
   * Gives how far the view is from the top of the first row.
   *
   * @returns The distance, negative when the list starts inside the view or after it.
   */
  private _scrolled(): number {
    const scroller = membersOf(this._scroller!);
    const top = this._page ? 0 : scroller.getBoundingClientRect().top + scroller.clientTop;
    return top - this._edge() - this._inset;
  }

  /**
   * Gives where the edge of the element is in the window, scrolled with its rows when it scrolls by itself.
   *
   * @returns The distance from the top of the window.
   */
  private _edge(): number {
    const members = membersOf(this._element);
    const { top } = members.getBoundingClientRect();
    return this._scroller === this._element ? top - members.scrollTop : top;
  }

  /**
   * Reads where the first row of the list is, or would be, inside the element. Called only once the rows are rendered, as
   * the place of the first one rendered tells it.
   */
  private _readInset(): void {
    const row = membersOf(this._element).firstElementChild;
    if (row) {
      this._inset = membersOf(row).getBoundingClientRect().top - this._edge() - this._window!.offsetOf(this._window!.start());
    }
  }

  /**
   * Reads the height of the view.
   *
   * @returns The height, `0` when the list is not laid out.
   */
  private _readHeight(): number {
    if (!membersOf(this._element).getClientRects().length) {
      return 0;
    }

    return this._page ? innerHeight : membersOf(this._scroller!).clientHeight;
  }
}

/**
 * Tells whether an element comes after another one in the document.
 *
 * @param element - The element it is compared with.
 * @param other - The other one.
 * @returns `true` when it does.
 */
function isAfter(element: Element, other: Element): boolean {
  return (membersOf(element).compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/**
 * Tells whether nothing holds the focus, as after the element holding it is removed.
 *
 * @returns `true` when the next Tab starts from the top of the page.
 */
function isFocusLost(): boolean {
  return !document.activeElement || document.activeElement === document.body;
}
