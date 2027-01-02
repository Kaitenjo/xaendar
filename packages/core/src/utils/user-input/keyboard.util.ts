import { collectTabbables, membersOf } from '@xaendar/internals/dom';
import type { PressOptions } from '../../types/user-input/press-options.type';
import type { TabOptions } from '../../types/user-input/tab-options.type';
import { activeElement, warnWithoutDocumentFocus } from './focus.util';
import { keyInitOf, type KeyInit } from './key-init.util';

/**
 * The types of `<input>` the Enter key activates, as the browser activates a button.
 */
const BUTTON_TYPES = new Set(['submit', 'reset', 'button', 'image']);

/**
 * The types of `<input>` the Space key activates once released: the buttons, the checkboxes and the radios.
 */
const SPACE_TYPES = new Set([...BUTTON_TYPES, 'checkbox', 'radio']);

/**
 * The types of `<input>` holding a line of text, in which the Enter key submits the form (implicit submission): the
 * fields that block it when a form has several of them and no submit button.
 */
const IMPLICIT_SUBMISSION_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number']);

/**
 * Presses a key on an element, as the user does with the focus on it: a `keydown`, then a `keyup`, both bubbling,
 * composed (they leave the shadow roots, as the browser's do) and cancelable. The key is written in the syntax of the
 * key filters of the templates and of `@HostListener` (`'enter'`, `'escape'`, `'space'`, `'shift.tab'`,
 * `'arrowright'`, `'control.shift.z'`, `'code.keya'`, `'a'`, `'A'`), and the event carries the key and the physical
 * key in the exact case the browser gives them (`ArrowRight`, `' '` for `space`, `KeyA`), which the directives compare.
 *
 * The events are synthetic: the browser runs no default action for them, in happy-dom as in a real browser, so the
 * helper runs the ones of the keyboard itself, when no listener prevented the `keydown`, and only without Control, Alt
 * or Meta:
 * - Tab and Shift+Tab move the focus to the next or the previous element the Tab key reaches, as `tab` does;
 * - Enter clicks a `<button>`, an `<a href>` or an `<input>` button (`submit`, `reset`, `button`, `image`), and in a
 *   field holding a line of text of a form it submits the form: it clicks the first submit button of the form, or,
 *   without one, calls `requestSubmit()` when the field is the only one of its kind (implicit submission). A
 *   `keypress` comes before it, as in the browser, and prevents it when prevented: a component with
 *   `FormAssociatedDirective` of `@xaendar/forms` submits its form at that event, in a task `whenStable` waits for;
 * - Space clicks a `<button>`, an `<input>` button, a checkbox or a radio once the `keyup` is dispatched, unless a
 *   listener prevented it.
 *
 * Not emulated: the arrow keys in the radios of a group and in a `<select>`, the characters a key types into a field
 * (`typeText` types them), Escape closing a `<dialog>`, and the shortcuts of the browser.
 *
 * The `keyup` goes to the element holding the focus once the `keydown` ran, when it moved (after a Tab, the next
 * element), else to the element the `keydown` went to. The helper is synchronous: call `await whenStable()` before
 * reading what the listeners changed.
 *
 * @example
 * ```ts
 * const event = press('escape', fixture.query('dialog')!);
 * expect(event.defaultPrevented).toBe(true);
 * await whenStable();
 * ```
 *
 * @param keys - The key and its modifiers, separated by dots, in the syntax of the key filters.
 * @param target - The element the key is pressed on: the element holding the focus by default (`activeElement`), else
 *   `document.body`.
 * @param options - Whether the key is held down (`repeat`).
 * @returns The `keydown` dispatched, whose `defaultPrevented` tells whether a listener prevented it.
 * @throws If the text names no key, or a modifier that does not exist, or twice; or when Tab meets an element with a
 *   positive `tabindex` (see `tab`).
 */
export function press(keys: string, target?: Element, options?: PressOptions): KeyboardEvent {
  return pressKey(keyInitOf(keys), target ?? activeElement() ?? document.body, options?.repeat ?? false);
}

/**
 * Presses Tab, or Shift+Tab, on the element holding the focus (see `press`): when no listener prevents the `keydown`,
 * the focus moves to the next element the Tab key reaches in the document, or to the previous one, in the order the
 * user sees, through the shadow roots of the components and their slots, past the hidden, inert and disabled elements,
 * to one radio per group (the checked one, else the first one, the last one backward). With no element focused, it
 * reaches the first element, or the last one backward. A focus trap prevents it at its ends and moves the focus itself:
 * `tab` then gives the element it focused.
 *
 * It never goes round: past the last element (the first one backward) the focus leaves the page, as it goes to the
 * interface of the browser, and the element holding it is blurred, so that a test of a dialog sees the focus escape
 * when no focus trap holds it.
 *
 * @example
 * ```ts
 * focus(first);
 * expect(tab()).toBe(second);
 * expect(tab({ shift: true })).toBe(first);
 * ```
 *
 * @param options - Whether Shift is held, moving the focus backward.
 * @returns The element holding the focus once the keys are released, or `null` when no element does (`document.body`
 *   active).
 * @throws If an element the Tab key reaches has a positive `tabindex`: the helper does not follow the order it gives,
 *   which accessibility guidelines advise against.
 */
export function tab(options?: TabOptions): Element | null {
  press(options?.shift ? 'shift.tab' : 'tab');
  const active = activeElement();
  return active === document.body ? null : active;
}

/**
 * Dispatches a keyboard event on an element: bubbling, composed and cancelable, as the browser's.
 *
 * @param target - The element.
 * @param type - `keydown`, `keypress` or `keyup`.
 * @param init - The key, the physical key and the modifiers.
 * @param repeat - Whether the key is held down.
 * @returns The event dispatched.
 */
export function dispatchKeyboardEvent(target: Element, type: 'keydown' | 'keypress' | 'keyup', init: KeyInit, repeat = false): KeyboardEvent {
  const event = new KeyboardEvent(type, { ...init, repeat, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

/**
 * Presses a key on an element: the `keydown`, for Enter the `keypress` the browser submits the forms at, its default
 * action when no listener prevented them, then the `keyup`, and the activation of Space once it is released.
 *
 * @param init - The key, the physical key and the modifiers.
 * @param target - The element the key is pressed on.
 * @param repeat - Whether the key is held down.
 * @returns The `keydown` dispatched.
 */
function pressKey(init: KeyInit, target: Element, repeat: boolean): KeyboardEvent {
  const before = activeElement();
  const keydown = dispatchKeyboardEvent(target, 'keydown', init, repeat);
  const activates = !keydown.defaultPrevented && !keydown.ctrlKey && !keydown.altKey && !keydown.metaKey
    && (keydown.key !== 'Enter' || !dispatchKeyboardEvent(target, 'keypress', init, repeat).defaultPrevented)
    && runDefaultAction(keydown.key, keydown.shiftKey, target);
  const now = activeElement();
  const released = now !== before && now ? now : target;
  const keyup = dispatchKeyboardEvent(released, 'keyup', init);
  if (activates && released === target && !keyup.defaultPrevented) {
    (target as HTMLElement).click();
  }

  return keydown;
}

/**
 * Runs the default action of a key pressed on an element: Tab moves the focus, Enter activates a button or a link, or
 * submits a form.
 *
 * @param key - The key.
 * @param shift - Whether Shift is held.
 * @param target - The element the key is pressed on.
 * @returns `true` when the key is Space on an element it activates once released.
 */
function runDefaultAction(key: string, shift: boolean, target: Element): boolean {
  if (key === 'Tab') {
    moveFocus(shift);
  } else if (key === 'Enter') {
    if (isActivatedByEnter(target)) {
      target.click();
    } else if (target instanceof HTMLInputElement && IMPLICIT_SUBMISSION_TYPES.has(target.type) && target.form) {
      submitImplicitly(target.form);
    }
  }

  return key === ' ' && (target instanceof HTMLButtonElement || (target instanceof HTMLInputElement && SPACE_TYPES.has(target.type)));
}

/**
 * Tells whether the Enter key activates an element: a button, a link, or an `<input>` button.
 *
 * @param target - The element.
 * @returns `true` when Enter clicks the element.
 */
function isActivatedByEnter(target: Element): target is HTMLElement {
  return target instanceof HTMLButtonElement
    || (target instanceof HTMLAnchorElement && target.hasAttribute('href'))
    || (target instanceof HTMLInputElement && BUTTON_TYPES.has(target.type));
}

/**
 * Submits a form as the Enter key does in one of its fields: it clicks its default button, the first submit button of
 * the form in the order of the tree (`form.elements` leaves out the image buttons), which does nothing when it is
 * disabled, or without one submits the form when a single field blocks the implicit submission.
 *
 * @param form - The form.
 */
function submitImplicitly(form: HTMLFormElement): void {
  const members = membersOf(form);
  const buttons = (members.getRootNode() as ParentNode).querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input[type="submit" i], input[type="image" i]');
  const button = Array.from(buttons).find(candidate => candidate.form === form && (candidate.type === 'submit' || candidate.type === 'image'));
  if (button) {
    button.click();
  } else if (Array.from(members.elements).filter(control => control instanceof HTMLInputElement && IMPLICIT_SUBMISSION_TYPES.has(control.type)).length === 1) {
    members.requestSubmit();
  }
}

/**
 * Moves the focus as the Tab key does: to the next element it reaches in the document from the one holding the focus,
 * or to the previous one, blurring the element holding it past the ends.
 *
 * @param backward - Whether the focus moves backward.
 * @throws If an element the Tab key reaches has a positive `tabindex`.
 */
function moveFocus(backward: boolean): void {
  const active = activeElement();
  const tabbables = collectTabbables(document.body, { including: active, backward });
  const ordered = tabbables.find(element => element.tabIndex > 0);
  if (ordered) {
    throw new Error(`tab: ${describe(ordered)} has a positive tabindex, whose order the helper does not follow: use tabindex="0" and the order of the document, as the accessibility guidelines advise`);
  }

  const index = tabbables.indexOf(active as Element & HTMLOrSVGElement);
  const next = index < 0 ? tabbables[backward ? tabbables.length - 1 : 0] : tabbables[index + (backward ? -1 : 1)];
  if (next) {
    next.focus();
  } else {
    (active as (Element & HTMLOrSVGElement) | null)?.blur();
  }

  warnWithoutDocumentFocus();
}

/**
 * Describes an element in an error: its tag and its `id`.
 *
 * @param element - The element.
 * @returns The description.
 */
function describe(element: Element): string {
  return `<${element.localName}${element.id ? ` id="${element.id}"` : ''}>`;
}
