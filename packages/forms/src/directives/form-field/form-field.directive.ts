import { CustomDirective, CustomElement, Directive, HostListener, Property, type InputSignal } from '@xaendar/core';
import type { ReadonlySignal } from '@xaendar/reactivity';
import { computed, signal, untracked } from '@xaendar/reactivity';
import { NativeFieldTarget } from '../../models/native-field-target/native-field-target.model';
import type { FormError } from '../../types/form-error.type';
import type { FormFieldTarget } from '../../types/form-field-target.type';
import type { FormValidator } from '../../types/form-validator.type';
import type { NativeFormField } from '../../types/native-form-field.type';
import { findFormErrors, isNativeFormField, joinFormErrors, NO_FORM_ERRORS, NO_FORM_VALIDATORS } from '../../utils/form-field/form-field.utils';
import type { FormAssociatedDirective } from '../form-associated/form-associated.directive';

/**
 * Finds the `FormAssociatedDirective` among the host directives of a component, a subclass of it included.
 *
 * N.B. Deliberate, to keep the bundle small: told by its method, never by `instanceof`, which would link the class in the
 * applications whose fields are all native ones.
 *
 * @param element - The component.
 * @returns The directive, `undefined` when it declares none.
 */
function findBridge(element: CustomElement): FormAssociatedDirective | undefined {
  for (const directive of element.hostDirectives.values()) {
    if ('_createFieldTarget' in directive) {
      return directive as FormAssociatedDirective;
    }
  }

  return undefined;
}

/**
 * Gives a field of a form the states and the validators of Angular's `ngModel` and `formControl`: `untouched`,
 * `pristine`, `valid` and every error found, as read-only signals. The code using the field applies it in its template,
 * on a native field (`<input>`, `<select>`, `<textarea>`) or on a component declaring `FormAssociatedDirective`, and
 * reaches it with a query (`@Query.ref('name', { read: FormFieldDirective })`), as Angular's `#name="ngModel"`.
 *
 * The validators receive the value of the field: the one of the native field, read on its `input` and `change` events
 * as Angular's value accessors give it (see `readNativeValue`), or the one the component gives the form. Their errors
 * join the ones the field finds itself, the constraints of a native field (`required`, `minlength`, `type="email"`…,
 * with the message of the browser) or the validators of the component, in `errors`; to the browser they go as the
 * custom error of a native field (`setCustomValidity()`) or as the custom errors of the component, so the form blocks
 * the submission and `:invalid` matches. A disabled field, by its own attribute or by a `<fieldset>`, or one with the
 * `readonly` attribute, has no errors and is valid, as the browser leaves it out of the validation.
 *
 * The field is touched when the user leaves it (`focusout`), as Angular's on `blur`, and dirty as soon as the user
 * changes its value, an `input` or `change` event, even to the same value or back to the first one; an event of an
 * element inside a component counts only once the value of the component changes with it or after it. Both are reset with
 * the form owning the field at the reset: the one holding it, the one its `form` attribute names, rendered after it or
 * not, or the one it was moved into. A field moved by code into another shadow root no longer hears the resets, unless
 * moved with the component holding it, removed then inserted with the DOM APIs. A component also has them as custom
 * states for CSS (`:state(touched)`, `:state(dirty)`), removed when the directive stops; a native field has
 * `:user-invalid` already. On the server there are no effects nor events: it does nothing there, past refusing an
 * element that is no field.
 *
 * @example
 * ```html
 * @import { FormFieldDirective, minLength, required } from '@xaendar/forms'
 *
 * <input #name @@formField(validators="{[required(), minLength(2)]}") name="name" />
 * <ex-rating-input #rating @@formField name="rating" />
 * ```
 */
@Directive({
  selector: 'formField'
})
export class FormFieldDirective extends CustomDirective<HTMLElement> {
  /**
   * The validators of the field, as Angular's: each one receives its value and returns its errors by name with their
   * message, or `undefined` when the value passes. None by default.
   */
  @Property<InputSignal<readonly FormValidator[]>>(NO_FORM_VALIDATORS)
  public accessor validators!: InputSignal<readonly FormValidator[]>;
  /**
   * Whether the user has not left the field after focusing it since the form was reset: Angular's `untouched`.
   */
  public readonly untouched: ReadonlySignal<boolean>;
  /**
   * Whether the user has not changed the value since the form was reset: Angular's `pristine`. The user changes it with
   * an `input` or a `change` event on the field; a value written by the code of the application does not count, and a
   * value changed back is dirty all the same. An event of an element inside a component, as the search box of a menu,
   * counts only once the value of the component changes with it or after it. The radios of a group, which have one value,
   * are all dirty once the user chooses one.
   */
  public readonly pristine: ReadonlySignal<boolean>;
  /**
   * Whether the field has no error: Angular's `valid`.
   */
  public readonly valid: ReadonlySignal<boolean>;
  /**
   * Every error of the field: the one of the constraints of a native field or the ones of the validators of a
   * component first, then the ones of `validators`, then the ones of `setErrors`, each by name with its message; none
   * when the value passes, nor while the field is disabled or read-only, which the browser leaves out of the validation. The browser shows the
   * message of the first one only.
   */
  public readonly errors: ReadonlySignal<readonly FormError[]>;
  /**
   * The signal behind `untouched`.
   */
  private readonly _untouched = signal(true);
  /**
   * The signal behind `pristine`.
   */
  private readonly _pristine = signal(true);
  /**
   * The signal behind `valid`.
   */
  private readonly _valid = signal(true);
  /**
   * The signal behind `errors`.
   */
  private readonly _errors = signal<readonly FormError[]>(NO_FORM_ERRORS);
  /**
   * The errors the code gave with `setErrors`, until the user changes the value.
   */
  private readonly _given = signal<readonly FormError[]>(NO_FORM_ERRORS);
  /**
   * The errors of the field for its value now: its own ones, none while the browser does not validate it, then the ones
   * of the validators and the ones the code gave.
   *
   * N.B. Deliberate: a computed signal, so that a change runs the validators once: they run at once in the listener of
   * the event (see `_edit`), and the effect, which comes later in a microtask, finds their errors here. Do not call them
   * from `_validate`.
   */
  private readonly _found = computed(() => {
    const target = this._target;
    const validated = target.willValidate();
    const own = validated ? target.ownErrors() : NO_FORM_ERRORS;
    const validators = this.validators();
    const custom = validated ? joinFormErrors(validators.length ? findFormErrors(validators, target.value(), !own.length) : NO_FORM_ERRORS, this._given()) : NO_FORM_ERRORS;
    return { custom, errors: joinFormErrors(own, custom) };
  });
  /**
   * The field the directive works on, a native one or a component (see `FormFieldTarget`), set by `onInit`, before the
   * listeners are bound and the reset can come.
   *
   * N.B. Deliberate: one object per kind of field, chosen once, instead of fields and branches for each kind in the
   * directive, where every one would be empty or pointless for the other kind. Do not add them back.
   */
  private _target!: FormFieldTarget;
  /**
   * The document or the shadow root holding the element when the directive started, or when the component holding it
   * was inserted again, where its form lives: listened to for the resets, since `reset` is not composed.
   */
  private _root!: Node;
  /**
   * Listens to the resets of the forms of the root, in the capture phase, and takes the one of the form owning the field
   * now: the form fires `reset` before resetting its fields, so the field is read once the reset is done, in a task: a
   * reset the user starts runs the microtasks between the listeners and the reset of the fields. Only the reset of the
   * form itself counts, if no listener cancelled it: a `reset` bubbling from an element of the form, the one of another
   * form, or one cancelled, resets nothing. The owner is read as the event is dispatched, when it cannot change, so that
   * the other resets queue no task.
   */
  private readonly _onReset = (event: Event): void => {
    if (event.target === this._target.form) {
      setTimeout(() => !event.defaultPrevented && this._reset());
    }
  };

  /**
   * Creates the directive, exposing the state signals without their `set` (see `Signal.asReadonly`): the ones the
   * directive writes stay private.
   */
  constructor() {
    super();
    this.untouched = this._untouched.asReadonly();
    this.pristine = this._pristine.asReadonly();
    this.valid = this._valid.asReadonly();
    this.errors = this._errors.asReadonly();
  }

  /**
   * Chooses the field the directive works on, starts following its validity and listens to the resets of the forms of
   * its root.
   *
   * @throws When the element is neither a native field nor a component declaring `FormAssociatedDirective`, or a
   *   subclass of it.
   */
  public onInit(): void {
    const element = this.element;
    const bridge = element instanceof CustomElement ? findBridge(element) : undefined;
    if (!bridge && !isNativeFormField(element)) {
      throw new Error(`FormFieldDirective is applied to <${element.localName}>, which is neither a native field (<input>, <select>, <textarea>) nor a component declaring FormAssociatedDirective among its host directives`);
    }

    // The server, whose DOM has no MutationObserver nor getRootNode, runs no effect nor listener: nothing to follow there
    if (typeof MutationObserver === 'undefined') {
      return;
    }

    this._target = bridge ? bridge._createFieldTarget() : new NativeFieldTarget(element as NativeFormField, () => untracked(() => this._changed()));

    // Listened to before the validation runs, so that onDestroy finds the root even when a validator throws
    this._root = element.getRootNode();
    this._root.addEventListener('reset', this._onReset, true);
    this.effect(() => this._validate());
  }

  /**
   * Marks the field touched, as Angular's: to show the errors of every field at a submission, which `FormStateDirective`
   * does. The directive calls it when the user leaves the field, as Angular on `blur`: not when the form is submitted,
   * nor when it finds the field invalid, which a silent `checkValidity()` also does.
   */
  @HostListener('focusout')
  public markAsTouched(): void {
    this._setTouched(true);
  }

  /**
   * Marks the field pristine, as Angular's: once the code saved its value, which the field keeps.
   */
  public markAsPristine(): void {
    this._setDirty(false);
    // The target remembers the change of the user, which the next validation would find
    this._target.reset();
  }

  /**
   * Gives the field errors that no validator can find, as the ones the server answers with: they follow the others in
   * `errors` and block the submission as they do, from now until the user changes the field (an `input` or a `change`),
   * the form is reset, or the next call, which replaces them; an empty array removes them. A disabled or read-only field
   * shows them once it is neither.
   *
   * @param errors - The errors.
   */
  public setErrors(errors: readonly FormError[]): void {
    untracked(() => {
      this._given.set(errors);
      this._validate();
    });
  }

  /**
   * Lets the field take the value the user changed and validates it, which marks it dirty: a native field dispatches
   * `input` and `change` for it, also when the user writes what the field already holds, as pasting the same text does;
   * a component dispatches them itself. In the capture phase and at once, rather than in the microtask of the effect, so
   * that the listeners of the field and of the form find the errors and the validity of the new value.
   *
   * @param event - The event.
   */
  @HostListener('change', { capture: true })
  @HostListener('input', { capture: true })
  private _edit(event: Event): void {
    // The event may be dispatched inside an effect, which must not follow what is read here
    untracked(() => {
      this._target.edited(event);
      this._changed();
    });
  }

  /**
   * Validates the value the user changed, which the errors the code gave were not about.
   */
  private _changed(): void {
    this._given.set(NO_FORM_ERRORS);
    this._validate();
  }

  /**
   * Makes the field untouched and pristine after the reset of its form, letting it take what the reset left.
   */
  private _reset(): void {
    this._setTouched(false);
    this._given.set(NO_FORM_ERRORS);
    this.markAsPristine();
  }

  /**
   * Marks the field dirty once the user changed its value, then validates it: gives its errors (see `_found`), and shows
   * the browser the ones of the validators with its own ones. A field the browser does not validate,
   * disabled by its own attribute or by a `<fieldset>`, or read-only, has none, as its `validationMessage` and the errors
   * of Angular's disabled control: it blocks no submission.
   */
  private _validate(): void {
    const target = this._target;
    if (target.changed()) {
      this._setDirty(true);
    }

    const { custom, errors } = this._found();
    target.setCustomErrors(custom);
    this._errors.set(errors);
    this._valid.set(errors.length === 0);
  }

  /**
   * Sets whether the field is touched, and shows it to CSS where the field can.
   *
   * @param touched - Whether it is touched.
   */
  private _setTouched(touched: boolean): void {
    this._untouched.set(!touched);
    this._target.writeState('touched', touched);
  }

  /**
   * Sets whether the field is dirty, and shows it to CSS where the field can.
   *
   * @param dirty - Whether it is dirty.
   */
  private _setDirty(dirty: boolean): void {
    this._pristine.set(!dirty);
    this._target.writeState('dirty', dirty);
  }

  /**
   * Stops listening to the resets and following the field as the component holding it is removed with the DOM APIs: the
   * root, which may stay in the document, would hold the directive. Nothing to stop when `onInit` threw or followed
   * nothing, on the server.
   */
  public onDisconnect(): void {
    const target = this._target as FormFieldTarget | undefined;
    if (target) {
      this._root.removeEventListener('reset', this._onReset, true);
      target.suspend?.();
    }
  }

  /**
   * Listens again to the resets of the root holding the field, maybe another one, and follows it again, as the component
   * holding it is inserted again.
   */
  public onConnect(): void {
    const target = this._target as FormFieldTarget | undefined;
    if (target) {
      this._root = this.element.getRootNode();
      this._root.addEventListener('reset', this._onReset, true);
      target.resume?.();
    }
  }

  /**
   * Stops listening to the resets, and removes the errors and the custom states the directive gave the field. Nothing
   * to stop when `onInit` threw, the element being no field: the runtime destroys the directive all the same.
   */
  public onDestroy(): void {
    const target = this._target as FormFieldTarget | undefined;
    if (!target) {
      return;
    }

    this._root.removeEventListener('reset', this._onReset, true);
    target.setCustomErrors(NO_FORM_ERRORS);
    target.destroy();
  }
}
