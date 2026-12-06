import type { RovingFocusOptions } from '../../types/roving-focus-options.type';
import { isDisabled, isShown } from '../../utils/tabbable/tabbable.utils';

/**
 * The items `@@rovingFocus` moves the focus among when its `items` are left out: the roles of the composite widgets of
 * WAI-ARIA.
 */
export const ROVING_FOCUS_ITEMS = '[role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="treeitem"], [role="gridcell"], [role="row"]';

/**
 * The attributes making an item enter or leave the ones the focus moves among.
 */
const WATCHED_ATTRIBUTES = ['disabled', 'aria-disabled', 'hidden', 'inert'];

/**
 * The groups started, by their container: a group leaves out the items of the groups it holds (a toolbar holding a
 * menu, a tree holding a group of its own), which their own group manages.
 */
const GROUPS = new WeakMap<Element, RovingFocus>();

/**
 * The roving tabindex of a composite widget (a list, a menu, tabs, a toolbar), as the patterns of WAI-ARIA ask: the
 * group is a single stop of the Tab key, its active item having `tabindex="0"` and the others `-1`, and the arrow keys,
 * `Home` and `End` move the focus among the items.
 *
 * The items are read from the container whenever they are needed, never kept: a `MutationObserver` makes another item
 * active when the active one leaves, as a `@for` or an `@if` removing it, or is disabled.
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
   */
  constructor(container: HTMLElement, options: RovingFocusOptions) {
    this._container = container;
    this._options = options;
    this._observer = new MutationObserver(() => this.sync());
    this._observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES });
    GROUPS.set(container, this);
    this.sync();
    syncOuterGroups(container);
  }

  /**
   * Changes the options, the items included.
   *
   * @param options - The new options.
   */
  public setOptions(options: RovingFocusOptions): void {
    this._options = options;
    this.sync();
  }

  /**
   * Gives the items the focus moves among: the descendants of the container matching the selector, enabled and shown,
   * read again at each key: an item hidden by a class or a style is skipped from the next one. The items of a group it
   * holds are left out.
   *
   * @returns The items, in the order of the document.
   */
  public items(): HTMLElement[] {
    return this._found().filter(isAvailable);
  }

  /**
   * Keeps one item active, the current one while it is among the items, else the selected, checked or current one,
   * else the first one, giving it `tabindex="0"` and the others `-1`.
   */
  public sync(): void {
    const items = this.items();
    if (this._active === null || !items.includes(this._active)) {
      this._active = items.find(isCurrent) ?? items[0] ?? null;
    }

    this._writeTabIndexes();
  }

  /**
   * Moves the focus for the keys of the pattern pressed on an item, `preventDefault` for them only, and makes active an
   * item focused by the mouse or by code.
   *
   * @param event - A `keydown` or a `focusin` heard on the container.
   */
  public handleEvent(event: Event): void {
    const items = this.items();
    const index = items.indexOf(event.target as HTMLElement);
    if (index === -1) {
      return;
    }

    if (event.type === 'focusin') {
      this._activate(items, index);
      return;
    }

    const next = this._nextIndex(event as KeyboardEvent, index, items.length);
    if (next !== undefined) {
      event.preventDefault();
      this._activate(items, next);
      items[next].focus();
    }
  }

  /**
   * Stops following the items: their `tabindex` stays as written.
   */
  public destroy(): void {
    this._observer.disconnect();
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
   * @param items - The items.
   * @param index - The index of the item.
   */
  private _activate(items: HTMLElement[], index: number): void {
    this._active = items[index];
    this._writeTabIndexes();
  }

  /**
   * Gives the active item `tabindex="0"` and every other element matching the selector `-1`, the ones left out of the
   * items included: an `aria-disabled` one stays focusable, and would be another Tab stop. The attribute is compared,
   * not `tabIndex`: an element the browser does not focus by its nature (`li`, `div`) has a `tabIndex` of `-1` already,
   * yet without the attribute it takes the focus neither from the mouse nor from code.
   */
  private _writeTabIndexes(): void {
    const found = this._found();
    for (let i = 0; i < found.length; i++) {
      const tabIndex = found[i] === this._active ? '0' : '-1';
      if (found[i].getAttribute('tabindex') !== tabIndex) {
        found[i].setAttribute('tabindex', tabIndex);
      }
    }
  }

  /**
   * Gives the index of the item a key moves the focus to.
   *
   * @param event - The `keydown`.
   * @param index - The index of the item holding the focus.
   * @param count - The number of items.
   * @returns The index, `undefined` for a key the pattern does not handle, or pressed with `Alt`, `Control` or `Meta`.
   */
  private _nextIndex(event: KeyboardEvent, index: number, count: number): number | undefined {
    if (event.altKey || event.ctrlKey || event.metaKey) {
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

    const next = index + step;
    return wrap ? (next + count) % count : Math.min(Math.max(next, 0), count - 1);
  }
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
 * `visibility: hidden`, the browser focusing neither).
 *
 * @param item - The item.
 * @returns `true` when the focus can move to it.
 */
function isAvailable(item: HTMLElement): boolean {
  return !isDisabled(item)
    && item.getAttribute('aria-disabled') !== 'true'
    && item.closest('[hidden], [inert]') === null
    && isShown(item);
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
