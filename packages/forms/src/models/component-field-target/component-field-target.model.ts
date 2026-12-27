import type { FormAssociatedDirective } from '../../directives/form-associated/form-associated.directive';
import type { FormError } from '../../types/form-error.type';
import type { FormFieldTarget } from '../../types/form-field-target.type';
import { writeState } from '../../utils/form-field/form-field.utils';

/**
 * A component as `FormFieldDirective` works on it, through its `FormAssociatedDirective`: its value is the signal it
 * gives the form, its own errors the ones of its validators, the errors of the validators of the directive join them in
 * its validity, and its states go to CSS as custom states (`:state(touched)`). Its value is followed by itself, so the
 * reset of the form leaves nothing to read.
 */
export class ComponentFieldTarget implements FormFieldTarget {
  /**
   * The bridge of the component with the form.
   */
  private readonly _bridge: FormAssociatedDirective;

  /**
   * Takes the bridge of a component.
   *
   * @param bridge - The `FormAssociatedDirective` of the component.
   */
  constructor(bridge: FormAssociatedDirective) {
    this._bridge = bridge;
  }

  /**
   * The form owning the component now, as the browser tells its `ElementInternals`: the one holding it, or the one its
   * `form` attribute names.
   *
   * @returns The form, `null` when none owns it or the DOM has no `ElementInternals`.
   */
  public get form(): HTMLFormElement | null {
    return this._bridge.internals?.form ?? null;
  }

  /**
   * Gives the value the component gives the form, read from its signal.
   *
   * @returns The value, `undefined` before the component gives it.
   */
  public value(): unknown {
    return this._bridge.source?.();
  }

  /**
   * Tells whether the component is validated: not while a `<fieldset disabled>` holding it or its own `disabled`
   * attribute disables it, which the browser tells through `formDisabledCallback`.
   *
   * @returns `true` when it is validated.
   */
  public willValidate(): boolean {
    return !this._bridge.disabled();
  }

  /**
   * Gives the errors of the validators of the component.
   *
   * @returns The errors.
   */
  public ownErrors(): readonly FormError[] {
    return this._bridge.errors();
  }

  /**
   * Gives the component the errors of the validators of the directive, joining its own ones in its validity.
   *
   * @param errors - The errors.
   */
  public setCustomErrors(errors: readonly FormError[]): void {
    this._bridge.setCustomErrors(errors);
  }

  /**
   * Lets the bridge take the value and find the errors of the component now, whichever of the bridge and the directive
   * hears the event first.
   */
  public edited(): void {
    this._bridge.update();
  }

  /**
   * Does nothing: the reset of the form writes the value back through the bridge.
   */
  public reset(): void {
    // FormAssociatedDirective.formResetCallback writes the value back
  }

  /**
   * Shows a state of the component as a custom state, where the DOM has `ElementInternals`.
   *
   * @param state - The name of the state.
   * @param on - Whether the component has it.
   */
  public writeState(state: string, on: boolean): void {
    const internals = this._bridge.internals;
    if (internals) {
      writeState(internals, state, on);
    }
  }

  /**
   * Removes the custom states the directive gave the component, which a directive applied later starts without: the
   * component follows its value itself, nothing else to stop.
   */
  public destroy(): void {
    this.writeState('touched', false);
    this.writeState('dirty', false);
  }
}
