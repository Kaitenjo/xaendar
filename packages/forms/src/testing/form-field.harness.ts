import { blur, clearText, focus, getDirective, selectOption, setChecked, typeText, whenStable } from '@xaendar/core/testing';
import { FormAssociatedDirective } from '../directives/form-associated/form-associated.directive';
import { FormFieldDirective } from '../directives/form-field/form-field.directive';
import type { FormError } from '../types/form-error.type';
import { isNativeFormField, readNativeValue } from '../utils/form-field/form-field.utils';

/**
 * The elements of the shadow root of a component {@link FormFieldHarness.focus} tries, in their order, when the
 * component itself takes no focus.
 */
const INNER_FOCUSABLE = 'input:not([type="hidden"]), select, textarea, button, [tabindex]';

/**
 * The harness of a field `@@formField` is applied to (see {@link formFieldHarness}): a native field (`<input>`,
 * `<select>`, `<textarea>`) or a component declaring `FormAssociatedDirective`. What it reads comes from the directive
 * and the field; what it does acts as the user does (the helpers of `@xaendar/core/testing`), then waits for
 * `whenStable()`.
 */
export type FormFieldHarness = {
  /**
   * The field the directive is applied to.
   */
  readonly element: HTMLElement;
  /**
   * The directive, whose signals a test reads.
   */
  readonly directive: FormFieldDirective;
  /**
   * Gives the value the validators receive: the one of a native field as Angular's value accessors read it (`checked`
   * for a checkbox, the `value` of the radio chosen in the group or `null`, a number or `null` for a number or a range,
   * the `FileList` of a file field, the values chosen for a multiple select, the text otherwise), or the value a
   * component gives `FormAssociatedDirective` (`undefined` before it gives one).
   *
   * @returns The value.
   */
  value(): unknown;
  /**
   * Gives every error of the field (`errors` of the directive), each by name with its message.
   *
   * @returns The errors.
   */
  errors(): readonly FormError[];
  /**
   * Gives the names of the errors of the field, in their order (`valueMissing`, `tooLong`, a name of your own): unlike
   * the messages of the browser, localized (happy-dom writes `Constraints not satisfied`), the same in every
   * environment.
   *
   * @returns The names.
   */
  errorNames(): string[];
  /**
   * Tells whether the field has no error: `valid` of the directive.
   *
   * @returns `true` when the field is valid.
   */
  valid(): boolean;
  /**
   * Tells whether the user has left the field since the form was reset: the negation of `untouched`.
   *
   * @returns `true` when the field is touched.
   */
  touched(): boolean;
  /**
   * Tells whether the user has changed the value since the form was reset: the negation of `pristine`.
   *
   * @returns `true` when the field is dirty.
   */
  dirty(): boolean;
  /**
   * Gives the message the browser shows for the field: its `validationMessage`, or the one of the `ElementInternals` of
   * a component (in happy-dom, the one of `installFakeElementInternals`; `''` without internals).
   *
   * @returns The message, `''` when the field is valid.
   */
  validationMessage(): string;
  /**
   * Gives the custom states of a component (`touched`, `dirty` and its own), which `:state()` matches in a browser and
   * never in happy-dom; none for a native field.
   *
   * @returns The states.
   */
  states(): ReadonlySet<string>;
  /**
   * Types text into the field as the user does (`typeText` of `@xaendar/core/testing`): the native `<input>` or
   * `<textarea>`, or the first one of the shadow root of a component. Then waits for `whenStable()`.
   *
   * @param text - The text typed.
   * @param options - Whether the text replaces the one of the field, rather than being typed at its end.
   * @throws If the field is no `<input>` nor `<textarea>` and its shadow root holds none.
   */
  type(text: string, options?: { replace?: boolean }): Promise<void>;
  /**
   * Erases the text of the field as the user does (`clearText`), the same element as {@link type}. Then waits for
   * `whenStable()`.
   *
   * @throws If the field is no `<input>` nor `<textarea>` and its shadow root holds none.
   */
  clear(): Promise<void>;
  /**
   * Selects options of the `<select>`, or of the first one of the shadow root of a component (`selectOption`). Then waits
   * for `whenStable()`.
   *
   * @param values - The values of the options.
   * @throws If the field is no `<select>` and its shadow root holds none.
   */
  select(...values: string[]): Promise<void>;
  /**
   * Checks or unchecks the checkbox or the radio, or the first one of the shadow root of a component (`setChecked`).
   * Then waits for `whenStable()`.
   *
   * @param checked - Whether it ends checked: `true` by default.
   * @throws If the field is no checkbox nor radio and its shadow root holds none.
   */
  check(checked?: boolean): Promise<void>;
  /**
   * Focuses the field (`focus` of `@xaendar/core/testing`): a component taking no focus itself gives it to the first
   * element of its shadow root that takes it. Then waits for `whenStable()`.
   *
   * @returns Whether the field, or an element of its shadow root, holds the focus.
   */
  focus(): Promise<boolean>;
  /**
   * Takes the focus away from the field, as a click outside of it does (`blur`): the field is touched. Then waits for
   * `whenStable()`.
   */
  blur(): Promise<void>;
};

/**
 * Creates the harness of a field `@@formField` is applied to: a test types, chooses and leaves the field as the user
 * does, then reads its value, its errors by name and its states, without a query written in the component for the test.
 *
 * In happy-dom a component field needs `installFakeElementInternals()` of `@xaendar/core/testing`, installed before the
 * component is mounted: without `ElementInternals` it gives the form no value nor validity.
 *
 * @example
 * ```ts
 * const name = formFieldHarness(fixture.query('input[name=name]')!);
 *
 * await name.focus();
 * await name.blur();
 * expect(name.errorNames()).toEqual(['valueMissing']);
 *
 * await name.type('Ada');
 * expect([name.value(), name.valid(), name.dirty()]).toEqual(['Ada', true, true]);
 * ```
 *
 * @param element - The field the directive is applied to.
 * @returns The harness.
 * @throws If `@@formField` is not applied to the element.
 */
export function formFieldHarness(element: Element): FormFieldHarness {
  const directive = getDirective(element, FormFieldDirective);
  if (!directive) {
    throw new Error(`formFieldHarness: @@formField is not applied to <${element.localName}${element.id ? ` id="${element.id}"` : ''}>: give the harness the field the template applies the directive to`);
  }

  const field = element as HTMLElement;
  const native = isNativeFormField(field) ? field : null;
  const bridge = native ? undefined : getDirective(field, FormAssociatedDirective);
  return {
    element: field,
    directive,
    value: () => native ? readNativeValue(native) : bridge?.source?.(),
    errors: () => directive.errors(),
    errorNames: () => directive.errors().map(error => error.name),
    valid: () => directive.valid(),
    touched: () => !directive.untouched(),
    dirty: () => !directive.pristine(),
    validationMessage: () => native ? native.validationMessage : bridge?.internals?.validationMessage ?? '',
    states: () => new Set(bridge?.internals?.states ?? []),
    type: async (text, options) => {
      typeText(control<HTMLInputElement | HTMLTextAreaElement>(field, 'input, textarea', 'an <input> or a <textarea>', 'type'), text, options);
      await whenStable();
    },
    clear: async () => {
      clearText(control<HTMLInputElement | HTMLTextAreaElement>(field, 'input, textarea', 'an <input> or a <textarea>', 'clear'));
      await whenStable();
    },
    select: async (...values) => {
      selectOption(control<HTMLSelectElement>(field, 'select', 'a <select>', 'select'), ...values);
      await whenStable();
    },
    check: async (checked = true) => {
      setChecked(control<HTMLInputElement>(field, 'input[type="checkbox"], input[type="radio"]', 'a checkbox or a radio', 'check'), checked);
      await whenStable();
    },
    focus: async () => {
      const focused = focus(field) || Array.from(field.shadowRoot?.querySelectorAll(INNER_FOCUSABLE) ?? []).some(inner => focus(inner));
      await whenStable();
      return focused;
    },
    blur: async () => {
      blur(field);
      await whenStable();
    }
  };
}

/**
 * Finds the element a method of the harness acts on: the field itself when it matches the selector, else the first
 * element of its shadow root matching it, as a component renders its `<input>`.
 *
 * @template Control - The type of the element.
 * @param field - The field.
 * @param selector - The elements the method acts on.
 * @param kind - What the method needs, which the error names.
 * @param method - The method, which the error names.
 * @returns The element.
 * @throws If the field does not match the selector and its shadow root holds no element matching it.
 */
function control<Control extends Element>(field: HTMLElement, selector: string, kind: string, method: string): Control {
  const found = field.matches(selector) ? field : field.shadowRoot?.querySelector(selector);
  if (!found) {
    throw new Error(`formFieldHarness: ${method}() needs ${kind}: <${field.localName}> is none, nor holds one in its shadow root`);
  }

  return found as unknown as Control;
}
