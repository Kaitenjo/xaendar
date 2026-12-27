import { isDisabled, isHiddenOrInert, isShown } from '@xaendar/internals';
import type { RovingFocusOptions } from '../../types/roving-focus-options.type';

/**
 * The items `@@rovingFocus` moves the focus among when its `items` are left out: the roles of the composite widgets of
 * WAI-ARIA.
 */
export const ROVING_FOCUS_ITEMS = '[role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="treeitem"], [role="gridcell"], [role="row"]';

/**
 * The attributes making an item enter or leave the ones the focus moves among, a class or a style hiding it included.
 */
const WATCHED_ATTRIBUTES = ['disabled', 'aria-disabled', 'hidden', 'inert', 'class', 'style'];

/**
 * The groups started, by their container: a group leaves out the items of the groups it holds (a toolbar holding a
 * menu, a tree holding a group of its own), which their own group manages.
 */
const GROUPS = new WeakMap<Element, RovingFocus>();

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
 * active when the active one leaves, as a `@for` or an `@if` removing it, or is disabled or hidden, and so does a
 * `ResizeObserver` for what no attribute of the container tells. An element gets back the `tabindex` it had once it is
 * no longer one of the group: with another selector, in a group started inside, or when the group stops.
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
    container.matches(options.items);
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
    this._container.matches(options.items);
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
    return this._found().filter(item => isAvailable(item, this._container));
  }

  /**
   * Keeps one item active, the current one while it is among the items, else the selected, checked or current one,
   * else the first one, giving it `tabindex="0"` and the others `-1`. While none is shown (a menu in a closed popover, tabs
   * in a hidden panel) it is one of the enabled ones, for the Tab key to find it as soon as the group is shown.
   */
  public sync(): void {
    const found = this._found();
    const active = this._active;
    // Whether the other items are available is read only once the active one is not: any class changing in the container
    // gets here
    if (active === null || !found.includes(active) || !isAvailable(active, this._container)) {
      const shown = found.filter(item => isAvailable(item, this._container));
      const items = shown.length ? shown : found.filter(isEnabled);
      this._active = active && items.includes(active) ? active : items.find(isCurrent) ?? items[0] ?? null;
    }

    this._writeTabIndexes(found);
  }

  /**
   * Moves the focus for the keys of the pattern pressed on an item, `preventDefault` for them only, and makes active an
   * item focused by the mouse or by code.
   *
   * @param event - A `keydown` or a `focusin` heard on the container.
   */
  public handleEvent(event: Event): void {
    const target = event.target as HTMLElement;
    const found = this._found();
    const items = found.filter(item => isAvailable(item, this._container));
    const index = items.indexOf(target);
    if (event.type === 'focusin') {
      if (index !== -1) {
        this._activate(found, target);
      }

      return;
    }

    // An item disabled while it holds the focus keeps it (an `aria-disabled` one stays focusable): the keys move from its
    // place, between the items around it
    if (index === -1 && !found.includes(target)) {
      return;
    }

    const next = index === -1
      ? this._nextIndex(event as KeyboardEvent, countItemsBefore(items, target), items.length, false)
      : this._nextIndex(event as KeyboardEvent, index, items.length, true);
    if (next !== undefined) {
      event.preventDefault();
      this._activate(found, items[next]);
      items[next].focus();
    }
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
   * Gives the descendants of the container matching the selector, outside the groups it holds.
   *
   * @returns The elements, in the order of the document.
   */
  private _found(): HTMLElement[] {
    const found = this._container.querySelectorAll<HTMLElement>(this._options.items);
    const owned = new Array<HTMLElement>();
    for (let i = 0; i < found.length; i++) {
      if (this._owns(found[i])) {
        owned.push(found[i]);
      }
    }

    return owned;
  }

  /**
   * Tells whether an element of the container belongs to this group: no group started between them.
   *
   * @param element - A descendant of the container.
   * @returns `true` when no group the container holds holds it.
   */
  private _owns(element: HTMLElement): boolean {
    for (let parent = element.parentElement!; parent !== this._container; parent = parent.parentElement!) {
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
   * Gives the index of the item a key moves the focus to.
   *
   * @param event - The `keydown`.
   * @param index - The index of the item holding the focus, or, when the element holding it is not an item, the number of
   *   items before it.
   * @param count - The number of items.
   * @param isItem - Whether the element holding the focus is the item of `index`, else it stands before that item.
   * @returns The index, `undefined` for a key the pattern does not handle, or pressed with `Alt`, `Control` or `Meta`, or
   *   without items.
   */
  private _nextIndex(event: KeyboardEvent, index: number, count: number, isItem: boolean): number | undefined {
    if (event.altKey || event.ctrlKey || event.metaKey || count === 0) {
      return undefined;
    }

    const { orientation, wrap } = this._options;
    const vertical = orientation !== 'horizontal';
    const horizontal = orientation !== 'vertical';
    const forward = getComputedStyle(this._container).direction === 'rtl' ? -1 : 1;
    let step: number;
    switch (event.key) {
      case 'Home':
        return 0;
      case 'End':
        return count - 1;
      case 'ArrowDown':
        step = vertical ? 1 : 0;
        break;
      case 'ArrowUp':
        step = vertical ? -1 : 0;
        break;
      case 'ArrowRight':
        step = horizontal ? forward : 0;
        break;
      case 'ArrowLeft':
        step = horizontal ? -forward : 0;
        break;
      default:
        step = 0;
    }

    if (step === 0) {
      return undefined;
    }

    // From an element standing before the item of `index`, a step forward reaches that item
    const next = index + step - (isItem || step < 0 ? 0 : 1);
    return wrap ? (next + count) % count : Math.min(Math.max(next, 0), count - 1);
  }
}

/**
 * Counts the items before an element of the container in the order of the document.
 *
 * @param items - The items, in the order of the document.
 * @param element - The element, which is not one of them.
 * @returns The number of items before it.
 */
function countItemsBefore(items: HTMLElement[], element: HTMLElement): number {
  let count = 0;
  while (count < items.length && items[count].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) {
    count++;
  }

  return count;
}

/**
 * Syncs the groups holding a container: the items of the group of the container are its own while it runs, theirs again
 * once it stops.
 *
 * @param container - The container of a group starting or stopping.
 */
function syncOuterGroups(container: Element): void {
  for (let parent = container.parentElement; parent !== null; parent = parent.parentElement) {
    GROUPS.get(parent)?.sync();
  }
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
    && container.closest('[hidden], [inert]') === null;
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
 * Tells whether an item is the selected, checked or current one, which is active at first.
 *
 * @param item - The item.
 * @returns `true` when it is.
 */
function isCurrent(item: HTMLElement): boolean {
  const current = item.getAttribute('aria-current');
  return item.getAttribute('aria-selected') === 'true' || item.getAttribute('aria-checked') === 'true' || (current !== null && current !== 'false');
}
