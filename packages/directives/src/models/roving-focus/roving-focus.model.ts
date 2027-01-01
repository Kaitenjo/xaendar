import { isDisabled, isHiddenOrInert, isShown, membersOf, readActiveElement } from '@xaendar/internals/dom';
import type { RovingFocusOptions } from '../../types/roving-focus-options.type';
import type { RowList } from '../../types/row-list.type';
import { ROW_LISTS } from '../../utils/row-list/row-list.utils';

/**
 * The items `@@rovingFocus` moves the focus among when its `items` are left out: the roles of the composite widgets of
 * WAI-ARIA.
 */
export const ROVING_FOCUS_ITEMS = '[role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="treeitem"], [role="gridcell"]';

/**
 * The attributes making an item enter or leave the ones the focus moves among, a class or a style hiding it included, and
 * the ones telling the item chosen.
 */
const WATCHED_ATTRIBUTES = ['disabled', 'aria-disabled', 'hidden', 'inert', 'class', 'style', 'aria-selected', 'aria-checked', 'aria-current'];

/**
 * The groups started, by their container: a group leaves out the items of the groups it holds (a toolbar holding a
 * menu, a tree holding a group of its own), which their own group manages. `@@typeahead` finds here the one of its element.
 */
export const GROUPS = new WeakMap<Element, RovingFocus>();

/**
 * The group that wrote the `tabindex` of each element and keeps the one it had (`_original`). An element moved by
 * code from a group to another one is found by the new one before, or after, the old one gives it back: the new one
 * takes over the `tabindex` the element had, instead of reading as such the one the old group wrote, which that group
 * would then write back over its own.
 */
const HOLDERS = new WeakMap<HTMLElement, RovingFocus>();

/**
 * The roving tabindex of a composite widget (a list, a menu, tabs, a toolbar), as the patterns of WAI-ARIA ask: the
 * group is a single stop of the Tab key, its active item having `tabindex="0"` and the others `-1`, and the arrow keys,
 * `Home` and `End` move the focus among the items.
 *
 * The items are read from the container whenever they are needed, never kept: a `MutationObserver` makes another item
 * active when the active one leaves, as a `@for` or an `@if` removing it, or is disabled or hidden, or when another one
 * is chosen, and so does a `ResizeObserver` for what no attribute of the container tells. An element gets back the
 * `tabindex` it had once it is no longer one of the group: with another selector, in a group started inside, or when the
 * group stops.
 */
export class RovingFocus implements EventListenerObject {
  /**
   * The container of the items.
   */
  private readonly _container: HTMLElement;
  /**
   * The options, the inputs of the directive.
   */
  private _options: RovingFocusOptions;
  /**
   * The item the Tab key reaches, `null` while there is none.
   */
  private _active: HTMLElement | null = null;
  /**
   * Follows the items entering and leaving the container.
   */
  private readonly _observer: MutationObserver;
  /**
   * Follows the size of the container: a popover opening or a media query shows the group, or hides an item, without
   * changing an attribute.
   */
  private readonly _resizes: ResizeObserver;
  /**
   * The `tabindex` each element had before the group wrote its own, `null` for none: given back once the element is no
   * longer one of the group, which would else leave a button out of the Tab order for good.
   */
  private readonly _original = new Map<HTMLElement, string | null>();

  /**
   * Gives the item the Tab key reaches.
   *
   * @returns The active item, `null` when there is none.
   */
  public get active(): HTMLElement | null {
    return this._active;
  }

  /**
   * Starts managing the items of a container, making one of them active.
   *
   * @param container - The container of the items.
   * @param options - The options.
   * @throws When the selector of the items is not a valid one: nothing is started.
   */
  constructor(container: HTMLElement, options: RovingFocusOptions) {
    // An invalid selector throws here, before anything is started: an observer already following the container would
    // throw again at each of its mutations, with nobody holding the group to stop it
    membersOf(container).matches(options.items);
    this._container = container;
    this._options = options;
    this._observer = new MutationObserver(() => this.sync());
    this._observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES });
    this._resizes = new ResizeObserver(() => this.sync());
    this._resizes.observe(container);
    GROUPS.set(container, this);
    // The groups holding the container first: they give back the `tabindex` of the items that are no longer theirs,
    // which this group then reads as the one they had
    syncOuterGroups(container);
    this.sync();
  }

  /**
   * Changes the options, the items included.
   *
   * @param options - The new options.
   * @throws When the selector of the items is not a valid one: the group keeps its options.
   */
  public setOptions(options: RovingFocusOptions): void {
    membersOf(this._container).matches(options.items);
    this._options = options;
    this.sync();
  }

  /**
   * Gives the items the focus moves among: the descendants of the container matching the selector, enabled and shown
   * (see {@link isAvailable}), read again at each key: an item hidden by a class or a style is skipped from the next
   * one. The items of a group it holds are left out.
   *
   * @returns The items, in the order of the document.
   */
  public items(): HTMLElement[] {
    return this.found().filter(item => isAvailable(item, this._container));
  }

  /**
   * Gives the descendants of the container matching the selector, outside the groups it holds.
   *
   * @returns The elements, in the order of the document.
   */
  public found(): HTMLElement[] {
    const found = membersOf(this._container).querySelectorAll<HTMLElement>(this._options.items);
    const owned = new Array<HTMLElement>();
    for (let i = 0; i < found.length; i++) {
      if (this._owns(found[i])) {
        owned.push(found[i]);
      }
    }

    return owned;
  }

  /**
   * Gives the long list an item is a row of, or is in a row of: the container itself or an element inside it.
   *
   * @param item - The item.
   * @returns The list, `undefined` for an item in none.
   */
  public listOf(item: HTMLElement): RowList | undefined {
    let element = item;
    while (element !== this._container && !ROW_LISTS.has(element)) {
      element = membersOf(element).parentElement!;
    }

    return ROW_LISTS.get(element);
  }

  /**
   * Tells whether a long list holds items of this group: it is the container, or inside it and outside the groups it holds.
   *
   * @param list - The container or a descendant.
   * @returns `true` when the keys pressed on it are for this group.
   */
  public holds(list: HTMLElement): boolean {
    return list === this._container || (!GROUPS.has(list) && this._owns(list));
  }

  /**
   * Keeps one item active, giving it `tabindex="0"` and the others `-1`: the one holding the focus; with the focus
   * outside the group the selected or checked one, on which the Tab key has to enter, or the current one when none is
   * (a calendar has today beside the day chosen); else the one active before, or the first one. While none is shown (a
   * menu in a closed popover, tabs in a hidden panel) it is one of the enabled ones, for the Tab key to find it as soon
   * as the group is shown.
   */
  public sync(): void {
    this._sync(readActiveElement(membersOf(this._container).getRootNode()));
  }

  /**
   * Moves the focus for the keys of the pattern pressed on an item, `preventDefault` for them only, makes active an item
   * focused by the mouse or by code, and the selected one again once the focus leaves the group. An item disabled while
   * it holds the focus keeps it (an `aria-disabled` one stays focusable): the keys move from its place. A key an item
   * handled (`defaultPrevented`) and the ones moving the caret of a text field are left to them. The ones pressed on a long
   * list, which took the focus from a row gone out of view, move it from that row.
   *
   * @param event - A `keydown`, a `focusin` or a `focusout` heard on the container.
   */
  public handleEvent(event: Event): void {
    if (event.type === 'focusout') {
      // What takes the focus is read from the event: the element losing it may still be the active one of the document
      const focused = (event as FocusEvent).relatedTarget as Element | null;
      if (!membersOf(this._container).contains(focused)) {
        this._sync(focused);
      }

      return;
    }

    const target = event.target as HTMLElement;
    const found = this.found();
    if (!found.includes(target)) {
      if (event.type === 'keydown' && !event.defaultPrevented && this.holds(target)) {
        ROW_LISTS.get(target)?.resume(this, event as KeyboardEvent);
      }

      return;
    }

    if (event.type === 'focusin') {
      if (isAvailable(target, this._container)) {
        this._activate(found, target);
      }

      return;
    }

    if (!event.defaultPrevented && !isFieldKey(event as KeyboardEvent)) {
      this.move(event as KeyboardEvent, target);
    }
  }

  /**
   * Gives the focus to an item, making it the active one.
   *
   * @param item - The item.
   */
  public focus(item: HTMLElement): void {
    this._activate(this.found(), item);
    this.listOf(item)?.keep(item);
    item.focus();
  }

  /**
   * Moves the focus for a key. Among items in rows, up and down follow the column. With `both`, whose arrows reach every
   * one of them, `Home` and `End` go to the ends of the row, with `Control` to the ones of the grid, and without `wrap`
   * the arrows stay in the row and in the column. An arrow with nowhere to go leaves the focus where it is.
   *
   * @param event - The `keydown`, left to the browser when the pattern does not handle it or no item is available.
   * @param target - The item holding the focus, or the one it goes on from.
   */
  public move(event: KeyboardEvent, target: HTMLElement): void {
    const step = this.stepOf(event, target);
    if (!step) {
      return;
    }

    const found = this.found();
    const { key, ctrlKey } = event;
    const { orientation, wrap } = this._options;
    const isItem = (item: HTMLElement) => isAvailable(item, this._container);
    const row = this._rowOf(target);
    const isGrid = row !== null && orientation === 'both';
    if (isEndKey(key)) {
      const isInRow = isGrid && !ctrlKey;
      const items = isInRow ? found.filter(item => this._rowOf(item) === row) : found;
      this._reach(event, undefined, step > 0 ? items.find(isItem) : items.findLast(isItem), step, isInRow, false);
      return;
    }

    const isVertical = isVerticalKey(key);
    const columns = row && isVertical ? this._columns(found) : null;
    const items = columns ? found.toSorted((a, b) => columns.get(a)! - columns.get(b)!) : found;
    let next: HTMLElement | undefined;
    let index = items.indexOf(target);
    for (let i = 0; i < items.length; i++) {
      index = wrap ? (index + step + items.length) % items.length : index + step;
      const item = items[index];
      if (!item || (isGrid && !wrap && (columns ? columns.get(item) !== columns.get(target) : this._rowOf(item) !== row))) {
        break;
      }

      if (isItem(item)) {
        next = item;
        break;
      }
    }

    this._reach(event, target, next, step, isGrid && !wrap && !isVertical, columns !== null);
  }

  /**
   * Tells which way a key moves the focus.
   *
   * @param event - The `keydown`.
   * @param target - The item holding the focus, or the one that held it, gone out of the page with its row.
   * @returns `1` forward, as `Home` looks for the first item from the start, `-1` backward, `0` for a key the pattern does
   *   not handle, or pressed with `Alt`, `Control` or `Meta`.
   */
  public stepOf({ key, altKey, ctrlKey, metaKey }: KeyboardEvent, target: HTMLElement): number {
    const { orientation } = this._options;
    const isEnd = isEndKey(key);
    if (altKey || metaKey || (ctrlKey && !(isEnd && orientation === 'both' && this._rowOf(target)))) {
      return 0;
    }

    if (isEnd) {
      return key === 'Home' ? 1 : -1;
    }

    const isVertical = isVerticalKey(key);
    if (orientation === (isVertical ? 'horizontal' : 'vertical') || (!isVertical && key !== 'ArrowRight' && key !== 'ArrowLeft')) {
      return 0;
    }

    const forward = getComputedStyle(this._container).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    return key === 'ArrowDown' || key === forward ? 1 : -1;
  }

  /**
   * Gives the column of an item among the ones of its row, which no other row is needed for: a row of a long list gone out
   * of view, no longer in the page, tells it too.
   *
   * @param item - The item.
   * @returns The column, to be compared only, `undefined` for an item in no row.
   */
  public columnOf(item: HTMLElement): number | undefined {
    const row = membersOf(this._rowOf(item));
    return row ? this._columns(Array.from(row.querySelectorAll<HTMLElement>(this._options.items))).get(item) : undefined;
  }

  /**
   * Stops following the items, giving them back the `tabindex` they had: without the group nothing moves the focus
   * among them, and the Tab key has to reach each one again. The groups holding the container then take them.
   */
  public destroy(): void {
    this._observer.disconnect();
    this._resizes.disconnect();
    this._release(new Set());
    GROUPS.delete(this._container);
    syncOuterGroups(this._container);
  }

  /**
   * Chooses the active item, as {@link sync} tells.
   *
   * @param focused - The element holding the focus, `null` for none.
   */
  private _sync(focused: Element | null): void {
    const found = this.found();
    const hasFocus = membersOf(this._container).contains(focused);
    const active = hasFocus && found.find(item => item === focused && isAvailable(item, this._container)) || this._active;
    const isChosen = found.some(isSelected) ? isSelected : isCurrent;
    this._active = active;
    // Whether the other items are available is read only when the active one may change: any class changing in the
    // container gets here
    if (!active || !found.includes(active) || !isAvailable(active, this._container) || (!hasFocus && !isChosen(active) && found.some(isChosen))) {
      const shown = found.filter(item => isAvailable(item, this._container));
      const items = shown.length ? shown : found.filter(isEnabled);
      this._active = items.find(isChosen) ?? items.find(item => item === active) ?? items[0] ?? null;
    }

    this._writeTabIndexes(found);
  }

  /**
   * Tells whether an element of the container belongs to this group: no group started between them.
   *
   * @param element - A descendant of the container.
   * @returns `true` when no group the container holds holds it.
   */
  private _owns(element: HTMLElement): boolean {
    for (let parent = element.parentElement!; parent !== this._container; parent = membersOf(parent).parentElement!) {
      if (GROUPS.has(parent)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Makes an item the active one.
   *
   * @param found - The elements matching the selector.
   * @param item - The item.
   */
  private _activate(found: HTMLElement[], item: HTMLElement): void {
    this._active = item;
    this._writeTabIndexes(found);
  }

  /**
   * Gives the active item `tabindex="0"` and every other element matching the selector `-1`, the ones left out of the
   * items included: an `aria-disabled` one stays focusable, and would be another Tab stop. The attribute is compared,
   * not `tabIndex`: an element the browser does not focus by its nature (`li`, `div`) has a `tabIndex` of `-1` already,
   * yet without the attribute it takes the focus neither from the mouse nor from code. The elements that no longer match
   * get back the `tabindex` they had.
   *
   * @param found - The elements matching the selector.
   */
  private _writeTabIndexes(found: HTMLElement[]): void {
    this._release(new Set(found));
    for (let i = 0; i < found.length; i++) {
      const element = found[i];
      const written = element.getAttribute('tabindex');
      if (!this._original.has(element)) {
        // Another group still holding it wrote its `tabindex`: the one the element had is the one that group keeps
        const holder = HOLDERS.get(element);
        this._original.set(element, holder ? holder._original.get(element)! : written);
        holder?._original.delete(element);
        HOLDERS.set(element, this);
      }

      const tabIndex = element === this._active ? '0' : '-1';
      if (written !== tabIndex) {
        element.setAttribute('tabindex', tabIndex);
      }
    }
  }

  /**
   * Gives back the `tabindex` they had to the elements the group wrote it on that are no longer its own.
   *
   * @param kept - The elements still matching the selector, outside the groups the container holds.
   */
  private _release(kept: ReadonlySet<HTMLElement>): void {
    for (const [element, tabIndex] of this._original) {
      if (!kept.has(element)) {
        tabIndex === null ? element.removeAttribute('tabindex') : element.setAttribute('tabindex', tabIndex);
        this._original.delete(element);
        HOLDERS.delete(element);
      }
    }
  }

  /**
   * Gives the focus to the item a key goes to, or has the long list it is in, or the one the focus leaves, bring it to the
   * row on the way that is not rendered yet.
   *
   * @param event - The `keydown`.
   * @param target - The item the focus leaves, `undefined` when the key goes to an end whatever the item.
   * @param next - The item found among the ones rendered, the target itself after going round all of them, `undefined` for
   *   none: the focus stays on the target.
   * @param step - `1` forward, `-1` backward.
   * @param isInRow - Whether the key stays in the row, rendered whole.
   * @param isColumn - Whether it stays in the column.
   */
  private _reach(event: KeyboardEvent, target: HTMLElement | undefined, next: HTMLElement | undefined, step: number, isInRow: boolean, isColumn: boolean): void {
    const isReached = (item: HTMLElement | undefined) => !!item && this.listOf(item)?.reach(this, target, next, step, isColumn);
    if (isInRow || !(isReached(target) || isReached(next))) {
      const item = next ?? target;
      if (!item || !isAvailable(item, this._container)) {
        return;
      }

      this.focus(item);
    }

    event.preventDefault();
  }

  /**
   * Gives the column of each item. The items sharing a cell, as the buttons acting on a row, make columns of their own
   * between it and the next one: the second button of a cell is above the second one of the row below. The columns read
   * from other items compare with these ({@link columnOf}), up to a thousand items in a cell.
   *
   * @param items - The items, in the order of the document.
   * @returns The columns, to be compared only.
   */
  private _columns(items: HTMLElement[]): ReadonlyMap<HTMLElement, number> {
    const columns = new Map<HTMLElement, number>();
    let row: Element | null = null;
    let cell = 0;
    let place = 0;
    for (const item of items) {
      const itemRow = this._rowOf(item);
      const itemCell = this._columnOf(item, itemRow);
      place = itemRow === row && itemCell === cell ? place + 1 : 0;
      row = itemRow;
      cell = itemCell;
      columns.set(item, cell + place / 1e3);
    }

    return columns;
  }

  /**
   * Gives the column of an item: the cells before its own in the row, each one counted for its `colspan`, as the empty one
   * the first week of a month starts with.
   *
   * @param item - The item.
   * @param row - Its row, `null` when it is in none.
   * @returns The column, `-1` for an item in no row.
   */
  private _columnOf(item: HTMLElement, row: Element | null): number {
    if (!row) {
      return -1;
    }

    let cell: Element = item;
    for (let parent = item.parentElement!; parent !== row; parent = membersOf(parent).parentElement!) {
      cell = parent;
    }

    let column = 0;
    while (cell.previousElementSibling) {
      cell = cell.previousElementSibling;
      column += (cell as HTMLTableCellElement).colSpan || 1;
    }

    return column;
  }

  /**
   * Gives the row of the container an item is in.
   *
   * @param item - The item.
   * @returns The row, `null` when the item is in none. The one of a long list gone out of view is no longer in the container.
   */
  private _rowOf(item: HTMLElement): Element | null {
    const row = membersOf(item.parentElement)?.closest('[role="row"], tr') ?? null;
    return !item.isConnected || membersOf(this._container).contains(row) ? row : null;
  }
}

/**
 * Syncs the groups holding a container: the items of the group of the container are its own while it runs, theirs again
 * once it stops.
 *
 * @param container - The container of a group starting or stopping.
 */
function syncOuterGroups(container: Element): void {
  for (let parent = membersOf(container).parentElement; parent !== null; parent = membersOf(parent).parentElement) {
    GROUPS.get(parent)?.sync();
  }
}

/**
 * Tells whether a key goes to an end of the group.
 *
 * @param key - The key.
 * @returns `true` for `Home` and `End`.
 */
function isEndKey(key: string): boolean {
  return key === 'Home' || key === 'End';
}

/**
 * Tells whether a key goes up or down.
 *
 * @param key - The key.
 * @returns `true` for the vertical arrows.
 */
function isVerticalKey(key: string): boolean {
  return key === 'ArrowDown' || key === 'ArrowUp';
}

/**
 * The types of `<input>` whose `Home` and `End` are their own, though the browser does not tell where their caret is.
 */
const TYPES_WITHOUT_CARET = ['number', 'email', 'range'];

/**
 * Tells whether a key belongs to the text field it is pressed in, an item or inside the shadow root of one: it moves the
 * caret, extends the selection, or chooses the text being composed. At the end of the text it has nowhere to move the
 * caret to, and moves the focus: the items after the field stay in reach. So do the arrows in a field whose caret the
 * browser does not tell (`selectionStart` is `null`), such as `type="number"`. An editable element (`contenteditable`) is
 * a text field too.
 *
 * @param event - The `keydown` of an arrow, `Home` or `End`.
 * @returns `true` when the key is left to the field.
 */
function isFieldKey(event: KeyboardEvent): boolean {
  const field = event.composedPath()[0];
  const isArea = field instanceof HTMLTextAreaElement;
  if (!isArea && !(field instanceof HTMLInputElement)) {
    return field instanceof HTMLElement && field.isContentEditable && isEditableKey(event, field);
  }

  const { key } = event;
  const { selectionStart, selectionEnd } = field;
  if (selectionStart === null) {
    return isEndKey(key) && TYPES_WITHOUT_CARET.includes(field.type);
  }

  if (event.isComposing) {
    return true;
  }

  if (!isArea && isVerticalKey(key)) {
    return false;
  }

  const end = goesBack(key, field) ? 0 : field.value.length;
  return event.shiftKey || selectionStart !== selectionEnd || selectionStart !== end;
}

/**
 * Tells whether a key belongs to the editable element it is pressed in, as {@link isFieldKey} does for a field: until no
 * text is left between the caret and the end the key goes to.
 *
 * @param event - The `keydown` of an arrow, `Home` or `End`.
 * @param field - The editable element, focused.
 * @returns `true` when the key is left to the element.
 */
function isEditableKey(event: KeyboardEvent, field: HTMLElement): boolean {
  if (event.isComposing || event.shiftKey) {
    return true;
  }

  const caret = readSelection(field);
  if (!caret) {
    return false;
  }

  const rest = document.createRange();
  rest.selectNodeContents(field);
  goesBack(event.key, field) ? rest.setEnd(caret.startContainer, caret.startOffset) : rest.setStart(caret.startContainer, caret.startOffset);
  // The caret never goes past the whitespace laying out the template around the text, which is not shown
  return !caret.collapsed || /[^ \t\n\r\f]/.test(rest.toString());
}

/**
 * Reads the selection inside an editable element. In a shadow root each browser tells it in its own way: Chromium from
 * the root, Firefox from the document, Safari from the document asked for that root.
 *
 * @param field - The editable element.
 * @returns The selection, nothing when it is elsewhere or the browser does not tell it.
 */
function readSelection(field: HTMLElement): AbstractRange | undefined {
  const root = field.getRootNode() as Document | ShadowRoot & Partial<Pick<Document, 'getSelection'>>;
  const selection = root.getSelection?.() ?? getSelection()!;
  const isInside = (range: AbstractRange | undefined): range is AbstractRange => !!range && field.contains(range.startContainer);
  let range: AbstractRange | undefined = selection.rangeCount ? selection.getRangeAt(0) : undefined;
  if (!isInside(range) && root instanceof ShadowRoot && selection.getComposedRanges) {
    try {
      [range] = selection.getComposedRanges({ shadowRoots: [root] });
    } catch {
      // The first versions of Safari with this method take the roots themselves
      [range] = selection.getComposedRanges(root as GetComposedRangesOptions);
    }
  }

  return isInside(range) ? range : undefined;
}

/**
 * Tells whether a key moves the caret of a field towards the start of its text.
 *
 * @param key - An arrow, `Home` or `End`.
 * @param field - The field, whose direction swaps the arrows.
 * @returns `true` towards the start.
 */
function goesBack(key: string, field: Element): boolean {
  return key === 'Home' || key === 'ArrowUp' || key === (getComputedStyle(field).direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
}

/**
 * Tells whether an item can take the focus: not disabled, hidden or inert, and shown (not `display: none` nor
 * `visibility: hidden`, the browser focusing neither), the slots it is assigned to and the hosts above it up to the
 * container included (`isHiddenOrInert` of `@xaendar/internals`: happy-dom's `checkVisibility` stops at a slot and at
 * a shadow root, as a light child of a component assigned to a slot in a box not rendered of its shadow root). Also
 * read by `rovingFocusHarness` of the testing entry, which lists the items as the group does.
 *
 * @param item - The item.
 * @param container - The container of the items.
 * @returns `true` when the focus can move to it.
 */
export function isAvailable(item: HTMLElement, container: HTMLElement): boolean {
  return isEnabled(item)
    && isShown(item)
    && !isHiddenOrInert(item, container)
    && membersOf(container).closest('[hidden], [inert]') === null;
}

/**
 * Tells whether an item is not disabled, by the property `disabled` or by `aria-disabled`.
 *
 * @param item - The item.
 * @returns `true` when it is enabled.
 */
function isEnabled(item: HTMLElement): boolean {
  return !isDisabled(item) && item.getAttribute('aria-disabled') !== 'true';
}

/**
 * Tells whether an item is selected or checked.
 *
 * @param item - The item.
 * @returns `true` when it is.
 */
function isSelected(item: HTMLElement): boolean {
  return item.getAttribute('aria-selected') === 'true' || item.getAttribute('aria-checked') === 'true';
}

/**
 * Tells whether an item is the current one of its group, as the link to the page shown: an empty `aria-current` is
 * `false`, as for the browser.
 *
 * @param item - The item.
 * @returns `true` when it is.
 */
function isCurrent(item: HTMLElement): boolean {
  const current = item.getAttribute('aria-current');
  return !!current && current !== 'false';
}
