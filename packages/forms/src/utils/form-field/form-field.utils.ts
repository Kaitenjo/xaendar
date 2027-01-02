import { membersOf } from '@xaendar/internals/dom';
import type { FormError } from '../../types/form-error.type';
import type { FormValidator } from '../../types/form-validator.type';
import type { NativeFormField } from '../../types/native-form-field.type';
import type { ValidityFlag } from '../../types/validity-flag.type';

/**
 * The errors of a value that passes, shared so that a validity computed again with no error is not a change.
 */
export const NO_FORM_ERRORS: readonly FormError[] = Object.freeze([]);

/**
 * The validators of a field with none, shared by every directive.
 */
export const NO_FORM_VALIDATORS: readonly FormValidator[] = Object.freeze([]);

/**
 * The tags of the native fields holding a value with a validity of its own: a custom element cannot have them, its
 * name holding a `-`, so a component declaring a `setCustomValidity` of its own is never taken for one.
 */
const NATIVE_FIELD_TAGS: ReadonlySet<string> = new Set(['input', 'select', 'textarea']);

/**
 * The flags of `ValidityState` an error can set by its name on a component, in the order the browser checks them on a
 * native field; an error of another name sets `customError`.
 */
const VALIDITY_FLAGS: readonly ValidityFlag[] = ['valueMissing', 'typeMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'];

/**
 * The message the browser shows for errors whose messages are all empty, since it takes no empty message for an error.
 */
const DEFAULT_MESSAGE = 'This value is not valid.';

/**
 * The elements taking the focus of the user, not disabled: the ones the browser can show a message on.
 */
const FOCUSABLE = ':is(a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]):not([tabindex^="-"], :disabled)';

/**
 * What `checkVisibility` checks besides `display: none`: `visibility: hidden`, which takes no focus either, under both the
 * name of the specification and the one Chrome first shipped.
 */
const VISIBILITY_CHECK: CheckVisibilityOptions = { visibilityProperty: true, checkVisibilityCSS: true };

/**
 * Finds the errors of a value, computed by validators in order: each error of each validator, in the order they are
 * returned.
 *
 * @param validators - The validators.
 * @param value - The value they check.
 * @param passes - Whether the field itself finds no error in it, told to the validators (see `FormValidator`).
 * @returns The errors, {@link NO_FORM_ERRORS} when none of the validators finds one.
 */
export function findFormErrors(validators: readonly FormValidator[], value: unknown, passes = true): readonly FormError[] {
  const found = new Array<FormError>();
  for (let i = 0; i < validators.length; i++) {
    const errors = validators[i](value, passes && !found.length);
    if (!errors) {
      continue;
    }

    for (const name in errors) {
      const message = errors[name];
      if (message !== undefined) {
        found.push({ name, message });
      }
    }
  }

  return found.length ? found : NO_FORM_ERRORS;
}

/**
 * Joins two lists of errors, either of them possibly empty.
 *
 * @param first - The first errors.
 * @param second - The errors after them.
 * @returns Both lists in one, one of them as it is when the other is empty.
 */
export function joinFormErrors(first: readonly FormError[], second: readonly FormError[]): readonly FormError[] {
  if (!first.length) {
    return second;
  }

  return second.length ? first.concat(second) : first;
}

/**
 * Gives the form the validity of a component: valid without errors, otherwise with the flag of each error, the one of
 * its name or `customError` for a name of your own, and the message of the first one (see {@link validityMessage}),
 * which the browser shows on the anchor.
 *
 * @param internals - The `ElementInternals` of the element.
 * @param errors - The errors of the component.
 * @param anchor - The element of its shadow root the browser shows the message on, `undefined` for the host.
 */
export function writeFormValidity(internals: ElementInternals, errors: readonly FormError[], anchor: HTMLElement | undefined): void {
  if (!errors.length) {
    // The first argument is required, even for a valid element
    internals.setValidity({});
    return;
  }

  const flags: ValidityStateFlags = {};
  for (let i = 0; i < errors.length; i++) {
    const name = errors[i].name as ValidityFlag;
    flags[VALIDITY_FLAGS.includes(name) ? name : 'customError'] = true;
  }

  internals.setValidity(flags, validityMessage(errors), anchor);
}

/**
 * Finds the first element a component shows that takes the focus now: in its shadow root, in the ones of the components
 * inside, and among the elements given to their slots, as the options of a group of choices.
 *
 * @param parent - The component, or an element inside it.
 * @returns The element, `undefined` when none takes the focus.
 */
export function findFocusable(parent: Element): HTMLElement | undefined {
  const assigned = parent instanceof HTMLSlotElement ? parent.assignedElements() : [];
  let index = 0;
  const holder = membersOf(parent);
  for (let child = assigned.length ? assigned[0] : (holder.shadowRoot ?? holder).firstElementChild; child; child = assigned.length ? assigned[++index] : membersOf(child).nextElementSibling) {
    const members = membersOf(child);
    if (members.hasAttribute('inert')) {
      continue;
    }

    const found = child instanceof HTMLElement && members.matches(FOCUSABLE) && members.checkVisibility(VISIBILITY_CHECK) ? child : findFocusable(child);
    if (found) {
      return found;
    }
  }

  return undefined;
}

/**
 * Tells whether a component holds an element, as the browser asks of the anchor of its validity: the component itself, an
 * element inside it, in its shadow root, or in the ones of the components inside.
 *
 * @param host - The component.
 * @param element - The element.
 * @returns `true` when the component holds it.
 */
export function holdsElement(host: Element, element: Element): boolean {
  for (let inner: Element | undefined = element; inner;) {
    if (host.contains(inner)) {
      return true;
    }

    const root: Node = membersOf(inner).getRootNode();
    inner = root instanceof ShadowRoot ? root.host : undefined;
  }

  return false;
}

/**
 * Chooses the message the browser shows for errors: the first one that is not empty, else a default one. The browser
 * takes no empty message for an error: a native field reads `setCustomValidity('')` as valid, and
 * `ElementInternals.setValidity` throws for a flag without a message.
 *
 * @param errors - The errors, at least one.
 * @returns The message.
 */
export function validityMessage(errors: readonly FormError[]): string {
  for (let i = 0; i < errors.length; i++) {
    if (errors[i].message) {
      return errors[i].message;
    }
  }

  return DEFAULT_MESSAGE;
}

/**
 * Adds or removes a custom state of an element, which CSS matches with `:state(name)`.
 *
 * @param internals - The `ElementInternals` of the element.
 * @param state - The name of the state.
 * @param on - Whether the element has it.
 */
export function writeState(internals: ElementInternals, state: string, on: boolean): void {
  on ? internals.states.add(state) : internals.states.delete(state);
}

/**
 * Tells whether an element is a native field: an `<input>`, a `<select>` or a `<textarea>`, a customized built-in
 * element extending one of them included. Read from the tag, which works on the server too, where the classes of the
 * native elements may not exist.
 *
 * @param element - The element.
 * @returns `true` for a native field.
 */
export function isNativeFormField(element: Element): element is NativeFormField {
  return NATIVE_FIELD_TAGS.has(element.localName);
}

/**
 * Reads the value of a native field, as Angular's value accessors give it: `checked` for a checkbox, for a radio the
 * `value` of the one chosen in its group or `null` when none is, a number or `null` when empty for a number or a range,
 * the `FileList` of a file field, whose `value` is a made-up path, the values chosen for a multiple select, the text
 * otherwise.
 *
 * @param field - The field.
 * @returns Its value.
 */
export function readNativeValue(field: NativeFormField): unknown {
  switch (field.localName) {
    case 'input':
      return readInputValue(field as HTMLInputElement);
    case 'select':
      const select = field as HTMLSelectElement;
      return select.multiple ? Array.from(select.selectedOptions, option => option.value) : field.value;
    default:
      return field.value;
  }
}

/**
 * Reads the error of a native field its own constraints give (`required`, `minlength`, `type="email"`…), with the
 * message of the browser, clearing first the custom error a directive gave it. The browser gives one message, for the
 * first constraint failing: one error at most.
 *
 * @param field - The field.
 * @returns Its error, {@link NO_FORM_ERRORS} when its constraints pass.
 */
export function readNativeErrors(field: NativeFormField): readonly FormError[] {
  field.setCustomValidity('');
  const validity = field.validity;
  
  for (let i = 0; i < VALIDITY_FLAGS.length; i++) {
    const name = VALIDITY_FLAGS[i];
    if (validity[name]) {
      return [{ name, message: field.validationMessage }];
    }
  }

  return NO_FORM_ERRORS;
}

/**
 * Tells whether two radios of the same document or shadow root are of the same group, one of which only is chosen: they
 * have the same name, not empty, and the same form.
 *
 * @param first - A radio.
 * @param second - Any element, maybe not a radio.
 * @returns `true` when both are radios of the same group.
 */
export function isSameRadioGroup(first: HTMLInputElement, second: HTMLInputElement): boolean {
  return second.type === 'radio' && first.name !== '' && second.name === first.name && second.form === first.form;
}

/**
 * Reads the value of a group of radios.
 *
 * @param radio - A radio of the group.
 * @returns The `value` of the radio chosen, `null` when none is.
 */
export function readRadioValue(radio: HTMLInputElement): string | null {
  if (radio.checked) {
    return radio.value;
  }

  const chosen = (radio.getRootNode() as ParentNode & Node).querySelectorAll<HTMLInputElement>('input[type="radio"]:checked');
  for (let i = 0; i < chosen.length; i++) {
    if (isSameRadioGroup(radio, chosen[i])) {
      return chosen[i].value;
    }
  }

  return null;
}

/**
 * Reads the value of an `<input>` by its type (see {@link readNativeValue}).
 *
 * @param input - The input.
 * @returns Its value.
 */
function readInputValue(input: HTMLInputElement): unknown {
  switch (input.type) {
    case 'checkbox':
      return input.checked;
    case 'radio':
      return readRadioValue(input);
    case 'number':
    case 'range':
      return input.value === '' ? null : Number(input.value);
    case 'file':
      return input.files;
    default:
      return input.value;
  }
}
