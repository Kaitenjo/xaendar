import type { ClearTextOptions } from '../../types/user-input/clear-text-options.type';
import type { TypeTextOptions } from '../../types/user-input/type-text-options.type';
import { activeElement, focus } from './focus.util';
import { keyInitOf, keyInitOfCharacter, type KeyInit } from './key-init.util';
import { dispatchKeyboardEvent, press } from './keyboard.util';

/**
 * A field the user types text into.
 */
type TextField = HTMLInputElement | HTMLTextAreaElement;

/**
 * The types of the fields `maxLength` applies to: the `<textarea>` and the `<input>` holding free text, a browser
 * ignoring it on the others (`number`, `date`, …).
 */
const LENGTH_LIMITED_TYPES: ReadonlySet<string> = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'textarea']);

/**
 * The types of `<input>` holding a value the user picks or fills in as a whole, with no caret to type after it: the
 * text typed takes its place.
 */
const WHOLE_VALUE_TYPES: ReadonlySet<string> = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range']);

/**
 * Types a text into a field as the user does, character by character, which happy-dom does not emulate and a synthetic
 * key event does not do in a browser. The field is focused first (see `focus`), then for each character:
 * - a `keydown` (see `press`; Shift held for a letter in uppercase);
 * - when no listener prevented it, and the field is not `readOnly`, a cancelable `beforeinput` (an `InputEvent` of
 *   `inputType` `insertText`, or `insertLineBreak` for a line break in a `<textarea>`, holding the character in `data`);
 * - when no listener prevented it either, the character inserted at the selection of the field (replacing the text
 *   selected; at its end for a type without selection, such as `email` or `number`; in place of the value of a date, a
 *   time, a colour or a range), unless it would make the value
 *   longer than its `maxLength`, which happy-dom does not check when a value is set (only for a `<textarea>` and an
 *   `<input>` of type `text`, `search`, `url`, `tel`, `email` or `password`, as a browser ignores it on the others);
 *   then an `input` (bubbling and composed), so that a two-way binding or a form field reads the new value;
 * - a `keyup`.
 *
 * A line break in an `<input>` presses Enter instead (see `press`), which submits its form. Once the text is typed, a
 * `change` is dispatched when the value changed, unless `change: false` is given: the browser dispatches it when the
 * field loses the focus. The value is the one the type of the field allows: a `number` field holds an empty one while
 * the text is not a number yet (`-`), as in the browser, and the number once it is. A date and a time are written
 * as their `value` holds them (`2026-01-31`, `10:30`), whatever format the browser shows, and hold an empty value until
 * they are complete. The helper is synchronous: call `await whenStable()` before reading what the listeners changed.
 *
 * @example
 * ```ts
 * typeText(fixture.query('input')!, 'Ada', { replace: true });
 * await whenStable();
 * expect(fixture.element.name()).toBe('Ada');
 * ```
 *
 * @param field - The `<input>` or `<textarea>`.
 * @param text - The text, typed character by character.
 * @param options - Whether the text replaces the value, and whether a `change` is dispatched at the end.
 * @throws If the field cannot take the focus: disabled, hidden, inert or not rendered.
 */
export function typeText(field: HTMLInputElement | HTMLTextAreaElement, text: string, options?: TypeTextOptions): void {
  takeFocus(field, 'typeText');
  const initial = field.value;
  let replace = options?.replace || WHOLE_VALUE_TYPES.has(field.type);
  // What the user sees in a field without selection, whose value may refuse the text typed so far, and that value
  let typed = initial;
  let held = initial;
  if (replace && hasSelection(field)) {
    field.setSelectionRange(0, initial.length);
  }

  for (const character of text) {
    if (character === '\n' && field instanceof HTMLInputElement) {
      press('enter', field);
    } else {
      // A listener that changed the value changed what the user sees too
      const value = hasSelection(field) || field.value !== held ? field.value : typed;
      const start = replace ? 0 : field.selectionStart ?? value.length;
      const end = replace ? value.length : field.selectionEnd ?? value.length;
      const next = value.slice(0, start) + character + value.slice(end);
      const fits = field.maxLength < 0 || next.length <= field.maxLength || !LENGTH_LIMITED_TYPES.has(field.type);
      const taken = edit(field, keyInitOfCharacter(character), character === '\n' ? 'insertLineBreak' : 'insertText', character === '\n' ? null : character, fits ? next : null, start + character.length);
      // The value selected stays so until a character takes its place
      if (taken !== null) {
        typed = next;
        held = taken;
        replace = false;
      }
    }
  }

  dispatchChange(field, initial, options?.change);
}

/**
 * Empties a field as the user does by selecting its whole value and pressing Backspace: the field is focused first (see
 * `focus`), then a `keydown`, a cancelable `beforeinput` (an `InputEvent` of `inputType` `deleteContentBackward`), the
 * value emptied and an `input` (bubbling and composed), when no listener prevented them, the field held a value and is
 * not `readOnly`, and a `keyup`. A `change` follows when the value changed, unless `change: false` is given. The helper
 * is synchronous: call `await whenStable()` before reading what the listeners changed.
 *
 * @example
 * ```ts
 * const input = fixture.query('input')!;
 * clearText(input);
 * await whenStable();
 * expect(getDirective(input, FormFieldDirective)!.errors().map(error => error.name)).toEqual(['valueMissing']);
 * ```
 *
 * @param field - The `<input>` or `<textarea>`.
 * @param options - Whether a `change` is dispatched at the end.
 * @throws If the field cannot take the focus: disabled, hidden, inert or not rendered.
 */
export function clearText(field: HTMLInputElement | HTMLTextAreaElement, options?: ClearTextOptions): void {
  takeFocus(field, 'clearText');
  const initial = field.value;
  if (hasSelection(field)) {
    field.setSelectionRange(0, initial.length);
  }

  edit(field, keyInitOf('backspace'), 'deleteContentBackward', null, initial ? '' : null, 0);
  dispatchChange(field, initial, options?.change);
}

/**
 * Focuses a field before text is typed into it.
 *
 * @param field - The field.
 * @param helper - The name of the helper, for its error.
 * @throws If the field cannot take the focus.
 */
function takeFocus(field: TextField, helper: string): void {
  if (!focus(field)) {
    throw new Error(`${helper}: the <${field.localName}> cannot take the focus (disabled, hidden, inert, not rendered, or a listener of the focus moved it), so the user cannot type into it`);
  }
}

/**
 * Edits the value of a field as a key pressed in it does: the `keydown`, then, unless a listener prevents them, the
 * `beforeinput`, the new value and the `input`, then the `keyup`.
 *
 * @param field - The field.
 * @param init - The key pressed.
 * @param inputType - The `inputType` of the input events.
 * @param data - The `data` of the input events: the text inserted, `null` for a line break or a deletion.
 * @param next - The value the key gives the field, `null` when it changes nothing (a value at its `maxLength`, an empty
 *   value deleted).
 * @param caret - Where the caret stands once the value is changed.
 * @returns The value the field took, as its type allows it, before the listeners of the `input` run: `null` when it was
 *   not changed.
 */
function edit(field: TextField, init: KeyInit, inputType: string, data: string | null, next: string | null, caret: number): string | null {
  let taken: string | null = null;
  const keydown = dispatchKeyboardEvent(field, 'keydown', init);
  if (!keydown.defaultPrevented && !field.readOnly && next !== null && field.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }))) {
    // A number whose point is just typed (`1.`) is that number for the browser, which refuses the point from code
    field.value = field.type === 'number' ? next.replace(/\.$/, '') : next;
    taken = field.value;
    if (hasSelection(field)) {
      field.setSelectionRange(caret, caret);
    }

    field.dispatchEvent(new InputEvent('input', { inputType, data, bubbles: true, composed: true }));
  }

  dispatchKeyboardEvent(activeElement() ?? field, 'keyup', init);
  return taken;
}

/**
 * Dispatches the `change` of a field once its value is typed, when it changed.
 *
 * @param field - The field.
 * @param initial - The value before the text was typed.
 * @param change - Whether the `change` is dispatched: `true` when left out.
 */
function dispatchChange(field: TextField, initial: string, change = true): void {
  if (change && field.value !== initial) {
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/**
 * Tells whether a field has a selection, which the types of `<input>` holding no free text (`email`, `number`) lack.
 *
 * @param field - The field.
 * @returns `true` when the field has a selection.
 */
function hasSelection(field: TextField): boolean {
  return field.selectionStart !== null;
}
