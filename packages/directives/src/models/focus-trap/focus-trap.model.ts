import { collectTabbables, deepActiveElement } from '../../utils/tabbable/tabbable.utils';

/**
 * The traps active, the innermost last: only the last one keeps the focus, so that a dialog opened by another one holds
 * it, and gives it back to the outer one once closed.
 */
const ACTIVE_TRAPS = new Array<FocusTrap>();

/**
 * Keeps the focus inside a container while it is active, as a modal dialog does: the Tab key goes from the last element
 * it reaches to the first one and back, and a focus moving outside, by the mouse or by code, is brought back. Active,
 * it focuses, a microtask later (once the content is rendered), the first element with `autofocus`, else the first one
 * the Tab key reaches, else the container; inactive,
 * it gives the focus back to the element holding it before.
 *
 * The elements are the ones of {@link collectTabbables}, the ones the components render in their shadow roots
 * included, read at each key, never kept.
 */
export class FocusTrap implements EventListenerObject {
  /**
   * The container keeping the focus.
   */
  private readonly _container: HTMLElement;
  /**
   * Whether the trap is active.
   */
  private _active = false;
  /**
   * The element holding the focus when the trap became active, `null` while it is inactive.
   */
  private _previous: HTMLElement | null = null;

  /**
   * Creates the trap of a container, inactive.
   *
   * @param container - The container keeping the focus.
   */
  constructor(container: HTMLElement) {
    this._container = container;
  }

  /**
   * Activates or deactivates the trap.
   *
   * @param active - Whether the trap keeps the focus.
   * @param restoreFocus - Whether a deactivation gives the focus back to the element holding it before, if still in the
   *   document.
   */
  public update(active: boolean, restoreFocus: boolean): void {
    if (active === this._active) {
      return;
    }

    this._active = active;
    if (active) {
      ACTIVE_TRAPS.push(this);
      this._previous = deepActiveElement() as HTMLElement | null;
      // A directive is started before its element renders its content: the elements to focus exist a microtask later
      queueMicrotask(() => this._active && this._focusFirst(true));
      return;
    }

    ACTIVE_TRAPS.splice(ACTIVE_TRAPS.indexOf(this), 1);
    const previous = this._previous;
    this._previous = null;
    if (restoreFocus && previous?.isConnected) {
      previous.focus();
    }
  }

  /**
   * Keeps the focus inside the container, when the trap is the innermost active one: a `keydown` of Tab on the
   * container goes round its elements, a `focusin` of the document outside it is brought back.
   *
   * @param event - A `keydown` heard on the container, or a `focusin` heard on the document.
   */
  public handleEvent(event: Event): void {
    if (ACTIVE_TRAPS[ACTIVE_TRAPS.length - 1] !== this) {
      return;
    }

    if (event.type === 'focusin') {
      if (!event.composedPath().includes(this._container)) {
        this._focusFirst(false);
      }

      return;
    }

    const key = event as KeyboardEvent;
    if (key.key !== 'Tab' || key.altKey || key.ctrlKey || key.metaKey) {
      return;
    }

    const tabbables = collectTabbables(this._container);
    const index = tabbables.indexOf(deepActiveElement() as HTMLElement);
    const last = tabbables.length - 1;
    const target = key.shiftKey
      ? index <= 0 ? tabbables[last] : undefined
      : index === -1 || index === last ? tabbables[0] : undefined;
    if (target !== undefined || last === -1) {
      event.preventDefault();
      target?.focus();
    }
  }

  /**
   * Focuses the first element of the container the Tab key reaches, the first one with `autofocus` first, or the
   * container itself when it holds none, giving it `tabindex="-1"` when it has no `tabindex`.
   *
   * @param autofocus - Whether an element with `autofocus` comes first.
   */
  private _focusFirst(autofocus: boolean): void {
    const tabbables = collectTabbables(this._container);
    const target = (autofocus ? tabbables.find(element => element.hasAttribute('autofocus')) : undefined) ?? tabbables[0];
    if (target) {
      target.focus();
      return;
    }

    if (!this._container.hasAttribute('tabindex')) {
      this._container.tabIndex = -1;
    }

    this._container.focus();
  }
}
