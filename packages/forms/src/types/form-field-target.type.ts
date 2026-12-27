import type { FormError } from './form-error.type';

/**
 * What `FormFieldDirective` works on, the same for every kind of field: a native one (`NativeFieldTarget`) or a
 * component with its `FormAssociatedDirective` (`ComponentFieldTarget`). The directive keeps the states and runs the
 * validators; the target reads and writes the field the way its kind asks.
 */
export type FormFieldTarget = {
  /**
   * The form owning the field now, read at each reset, whose reset makes it untouched and pristine: the one holding it,
   * or the one its `form` attribute names, also when it is rendered after the field or the field was moved into it.
   */
  readonly form: HTMLFormElement | null;
  /**
   * Gives the value of the field, read from a signal so that the validation follows it.
   *
   * @returns The value.
   */
  value(): unknown;
  /**
   * Tells whether the browser validates the field, as `willValidate` does: not when it is disabled, by its own
   * attribute or by a `<fieldset disabled>` holding it, nor when it is read-only. Read from a signal so that the
   * validation follows it.
   *
   * @returns `true` when the field is validated.
   */
  willValidate(): boolean;
  /**
   * Gives the errors the field finds itself: the constraints of a native field, the validators of a component.
   *
   * @returns The errors.
   */
  ownErrors(): readonly FormError[];
  /**
   * Gives the field the errors of the validators of the directive, which the browser shows with its own ones.
   *
   * @param errors - The errors, none to remove them.
   */
  setCustomErrors(errors: readonly FormError[]): void;
  /**
   * Takes what the user changed, on an `input` or a `change` event of the field, or of an element inside it.
   *
   * @param event - The event.
   */
  edited(event: Event): void;
  /**
   * Tells whether the user changed the value since the last reset, asked at each validation: the value of a component
   * may change after the event of an element inside it.
   *
   * @returns `true` once the user changed it.
   */
  changed(): boolean;
  /**
   * Takes the field as the reset of its form left it, no longer changed by the user.
   */
  reset(): void;
  /**
   * Shows a state of the field to CSS, where the field can have custom states.
   *
   * @param state - The name of the state.
   * @param on - Whether the field has it.
   */
  writeState(state: string, on: boolean): void;
  /**
   * Stops following the field, as the directive is destroyed, removing the states it showed to CSS.
   */
  destroy(): void;
  /**
   * Stops following what outside of the component holding the field would hold it, as that component is removed with
   * the DOM APIs; nothing for a field following nothing outside.
   */
  suspend?(): void;
  /**
   * Follows the field again as the component holding it is inserted again.
   */
  resume?(): void;
};
