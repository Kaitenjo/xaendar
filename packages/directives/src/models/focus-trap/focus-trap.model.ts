import { collectTabbables, deepActiveElement, isKeyboardScroller, type FocusableElement } from '@xaendar/internals/dom';
import { focusInitial, takesFocus } from '../../utils/initial-focus/initial-focus.utils';

/**
 * The traps active, the innermost last: only the last one keeps the focus, so that a dialog opened by another one holds
 * it, and gives it back to the outer one once closed. A trap deactivated under another one leaves the focus to it,
 * which gives it back in its turn: the focus ends on the same element in whatever order they are deactivated, the one
 * it would end on with the traps deactivated last first.
 */
const ACTIVE_TRAPS = new Array<FocusTrap>();

/**
 * The elements owed by a trap no other one was deactivated under: none.
 */
const NOTHING_OWED: readonly FocusableElement[] = [];

/**
 * The elements the Tab key stops at several times, on parts no script sees: the controls of a player, the day, the month
 * and the year of a date.
 */
const OWN_STOPS = 'audio[controls], video[controls], input:is([type="date"], [type="datetime-local"], [type="month"], [type="time"], [type="week"])';

/**
 * The `focusin` handled: one can be heard by the shadow root holding a container, then by the document. A set, not the
 * last one: bringing the focus back dispatches another `focusin` while the first one is still on its way.
 */
const HANDLED_FOCUS = new WeakSet<FocusEvent>();

/**
 * Keeps the focus inside a container while it is active, as a modal dialog does: the Tab key goes from the last element
 * it reaches to the first one and back, and a focus moving outside, by the mouse or by code, is brought back. Active,
 * it focuses, a microtask later (once the content is rendered), the first element with `autofocus` the browser can
 * focus (a title with `tabindex="-1"` too), else the first one the Tab key reaches, else the container, unless one of
 * its elements holds the focus by then (a panel made modal while the user fills it, a content focusing a field as it
 * renders); inactive, it gives the focus back to the element holding it when it became active.
 *
 * The elements are the ones of {@link collectTabbables}, the ones the components render in their shadow roots
 * included, read at each key, never kept. From one with stops of its own ({@link OWN_STOPS}) the browser moves the
 * focus, through its parts then out of it: from the one at an end of the container, to a stop put beside it for the time
 * of the key ({@link addStop}), which goes round.
 *
 * The `focusin` of the document does not tell a focus moving between two elements of the shadow root holding the
 * container: the target and the element losing the focus are the same host for the document, which does not hear it.
 * Active, the trap listens to the `focusin` of that shadow root too.
 */
export class FocusTrap implements EventListenerObject {
  /**
   * Whether the trap is active.
   */
  private _active = false;
  /**
   * The element holding the focus when the trap became active, `null` while it is inactive.
   */
  private _previous: FocusableElement | null = null;
  /**
   * The elements the traps deactivated under this one, which held the focus, would have given it back to, the one of
   * the trap activated first coming first: deactivated after this one, each would have moved the focus in its turn, the
   * first one last. This trap gives the focus to the first of them that takes it once deactivated, leaving it where
   * that one's focus moves it, whatever its own `restoreFocus`.
   */
  private _owed = NOTHING_OWED;
  /**
   * The shadow root holding the container whose `focusin` the trap listens to while active: the one of its activation,
   * kept since `@@portal` can move the container to another one.
   */
  private _root: ShadowRoot | null = null;

  /**
   * Creates the trap of a container, inactive.
   *
   * @param container - The container keeping the focus.
   */
  constructor(private readonly _container: HTMLElement) { }

  /**
   * Activates or deactivates the trap.
   *
   * @param active - Whether the trap keeps the focus.
   * @param restoreFocus - Whether a deactivation gives the focus back to the element holding it before, if still in the
   *   document: at once for the innermost trap, else once the traps activated after it are deactivated too.
   */
  public update(active: boolean, restoreFocus: boolean): void {
    if (active !== this._active) {
      this._active = active;
  
      if (active) {
        ACTIVE_TRAPS.push(this);
        const root = this._container.getRootNode();
        if (root instanceof ShadowRoot) {
          this._root = root;
          root.addEventListener('focusin', this, { capture: true });
        }
        this._previous = deepActiveElement();
        // A directive is started before its element renders its content: the elements to focus exist a microtask later,
        // when one of them may hold the focus already
        queueMicrotask(() => this._active && !this._holdsFocus() && this._focusFirst(true));
      } else {
        const index = ACTIVE_TRAPS.indexOf(this);
        ACTIVE_TRAPS.splice(index, 1);
        this._root?.removeEventListener('focusin', this, { capture: true });
        this._root = null;
        // What the traps deactivated under this one owed comes first: deactivated after this one, they would have
        // moved the focus last
        const targets = restoreFocus && this._previous ? [...this._owed, this._previous] : this._owed;
        this._previous = null;
        this._owed = NOTHING_OWED;
        const above = ACTIVE_TRAPS[index];
        if (above) {
          // A trap activated after this one holds the focus, and would take it back: it gives it back in its turn. What
          // it owes already comes from traps activated after this one
          above._owed = targets.length ? [...targets, ...above._owed] : above._owed;
        } else {
          // The focus ends where the first element taking it leaves it, the one of the trap activated first first, as
          // with the traps deactivated last first, that one moving it last: on it, or where its focus moves it (a
          // listener, a trap still active bringing it back from outside its container). One that cannot take it (the
          // `<body>` holding it when nothing did, an element gone or disabled since) leaves it to the next one. None
          // after it is focused: a trap still active would bring the focus back from one outside its container to its
          // first element in between
          for (const target of targets) {
            if (target.isConnected && takesFocus(target) && target !== document.body) {
              break;
            }
          }
        }
      }
  
    }
  }

  /**
   * Keeps the focus inside the container, when the trap is the innermost active one: a `keydown` of Tab on the
   * container goes round its elements, a `focusin` outside it is brought back.
   *
   * @param event - A `keydown` heard on the container, or a `focusin` heard on the document or on the shadow root
   *   holding the container.
   */
  public handleEvent(event: KeyboardEvent | FocusEvent): void {
    if (ACTIVE_TRAPS[ACTIVE_TRAPS.length - 1] !== this) {
      return;
    }

    if (event instanceof FocusEvent) {
      if (HANDLED_FOCUS.has(event)) {
        return;
      }

      HANDLED_FOCUS.add(event);
      if (!event.composedPath().includes(this._container)) {
        this._focusFirst(false);
      }
    } else {
      const key = event as KeyboardEvent;
      if (key.key !== 'Tab' || key.altKey || key.ctrlKey || key.metaKey) {
        return;
      }
  
      // The element holding the focus is listed where it is, tabbable or not (a heading with tabindex="-1" the user
      // clicked): the browser moves from it to its neighbours, and only the ends of the list go round
      const active = deepActiveElement();
      const tabbables = collectTabbables(this._container, { including: active, backward: key.shiftKey });
      if (key.shiftKey) {
        tabbables.reverse();
      }

      const index = tabbables.indexOf(active!);
      const ahead = tabbables.slice(index + 1);
      // The browser may go over a text that scrolls, out of the container when nothing else is ahead
      if (index !== -1 && !ahead.every(isKeyboardScroller)) {
        return;
      }

      const goOn = () => ahead.concat(tabbables).some(takesFocus);
      // A key of a script goes through no part: the helpers of a test take the element for one stop
      if (key.isTrusted && active?.matches(OWN_STOPS)) {
        addStop(active, key.shiftKey, goOn);
      } else {
        event.preventDefault();
        goOn();
      }
    }

  }

  /**
   * Tells whether an element of the container holds the focus, as the trap reads its content: through the shadow roots
   * and the slots of the components inside it. The container holding it itself does not count: it gives the focus to
   * its content, as when it gets it from outside.
   *
   * @returns `true` when the focus is inside the container.
   */
  private _holdsFocus(): boolean {
    const active = deepActiveElement();
    return !!active && collectTabbables(this._container, { including: active }).includes(active);
  }

  /**
   * Focuses the first element of the container the Tab key reaches, the first one with `autofocus` the browser can
   * focus first, or the container itself when none takes the focus, giving it `tabindex="-1"` when it has no `tabindex`.
   *
   * @param autofocus - Whether an element with `autofocus` comes first.
   */
  private _focusFirst(autofocus: boolean): void {
    if (focusInitial(this._container, autofocus)) {
      return;
    }

    if (!this._container.hasAttribute('tabindex')) {
      this._container.tabIndex = -1;
    }

    this._container.focus();
  }
}

/**
 * Puts a stop of the Tab key beside an element with stops of its own, for the time of a key: past the last part of the
 * element the browser gives it the focus. Without it the focus would go out of the container, where the trap does not
 * hear it enter an `<iframe>` or the interface of the browser.
 *
 * @param element - The element holding the focus.
 * @param backward - Whether the Tab key goes backward.
 * @param goOn - Moves the focus on from the stop.
 */
function addStop(element: Element, backward: boolean, goOn: () => void): void {
  const stop = document.createElement('span');
  stop.tabIndex = 0;
  // Shown where the element is, by the same slot, and out of the layout
  stop.slot = element.slot;
  stop.style.position = 'fixed';
  stop.addEventListener('focus', goOn);
  element[backward ? 'before' : 'after'](stop);
  // The browser moves the focus before any timer runs
  setTimeout(() => stop.remove());
}
