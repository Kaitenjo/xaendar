import type { FormAssociatedDirective } from '../../directives/form-associated/form-associated.directive';
import type { FormError } from '../../types/form-error.type';
import type { FormFieldTarget } from '../../types/form-field-target.type';
import type { FormValueSource } from '../../types/form-value-source.type';
import { writeState } from '../../utils/form-field/form-field.utils';

/**
 * A component as `FormFieldDirective` works on it, through its `FormAssociatedDirective`: its value is the signal it
 * gives the form, its own errors the ones of its validators, the errors of the validators of the directive join them in
 * its validity, and its states go to CSS as custom states (`:state(touched)`). Its value is followed by itself, so the
 * reset of the form leaves nothing to read.
 *
 * The events the component dispatches tell that the user changed its value; the ones of the elements inside it, whose
 * `input` crosses its shadow root, tell so only once its value changes: the search box of a menu is no part of it.
 */
export class ComponentFieldTarget implements FormFieldTarget {
  /**
   * The bridge of the component with the form.
   */
  private readonly _bridge: FormAssociatedDirective;
  /**
   * Whether the user changed the value since the last reset.
   */
  private _changed = false;
  /**
   * Whether the user changed an element inside the component since the last reset, which may change the value later: in
   * the listener of the component, which runs after the ones of the host in the capture phase, or once a delay is over.
   */
  private _changedInside = false;
  /**
   * The signal whose value `_settled` holds.
   */
  private _source: FormValueSource<unknown> | null = null;
  /**
   * The value the component had before the task running now, which the user may have changed just before the event telling
   * so: a listener of the `click` of a checkbox writes it before the `input` that follows, in the same task.
   */
  private _settled: unknown = undefined;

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
   * Tells whether the browser validates the component: not while a `<fieldset disabled>` holding it or its own `disabled`
   * attribute disables it, nor while it has the `readonly` attribute.
   *
   * @returns `true` when it is validated.
   */
  public willValidate(): boolean {
    return this._bridge.willValidate();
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
   * hears the event first. The value of a component giving the bridge none is not known to change: any event tells so.
   *
   * @param event - An `input` or a `change` of the component, or of an element inside it.
   */
  public edited(event: Event): void {
    const bridge = this._bridge;
    if (event.composedPath()[0] === bridge.element || !bridge.source) {
      this._changed = true;
    } else {
      this._changedInside = true;
    }

    bridge._edited(event);
  }

  /**
   * Tells whether the user changed the value: the component said so, or its value is another one after a change inside it.
   *
   * @returns `true` once the user changed it.
   */
  public changed(): boolean {
    const { source } = this._bridge;
    const value = this.value();
    if (source !== this._source) {
      this._source = source;
      this._settled = value;
    } else if (!Object.is(value, this._settled)) {
      this._changed ||= this._changedInside;
      setTimeout(() => this._settled = this.value());
    }

    return this._changed;
  }

  /**
   * Forgets what the user changed: the reset of the form writes the value back through the bridge
   * (`FormAssociatedDirective.formResetCallback`).
   */
  public reset(): void {
    this._changed = false;
    this._changedInside = false;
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
