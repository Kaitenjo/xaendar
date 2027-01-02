import { CustomDirective, Directive, Property, type Aliased, type InputSignal } from '@xaendar/core';
import type { ReadonlySignal } from '@xaendar/reactivity';
import { computed, signal, untracked } from '@xaendar/reactivity';
import { ComponentFieldTarget } from '../../models/component-field-target/component-field-target.model';
import { FieldNaming } from '../../models/field-naming/field-naming.model';
import type { FormError } from '../../types/form-error.type';
import type { FormFieldTarget } from '../../types/form-field-target.type';
import type { FormValidator } from '../../types/form-validator.type';
import type { FormValueSource } from '../../types/form-value-source.type';
import type { FormValue } from '../../types/form-value.type';
import { findFocusable, findFormErrors, holdsElement, joinFormErrors, NO_FORM_ERRORS, NO_FORM_VALIDATORS, writeFormValidity } from '../../utils/form-field/form-field.utils';
import { isTextInput, submitImplicitly } from '../../utils/implicit-submission/implicit-submission.utils';

/**
 * Makes a component a field of the form holding it, as the native ones are: its value goes with the form under the
 * `name` of the element, its validity blocks the submission, the reset of the form and a disabled `<fieldset>` reach it.
 * The bridge between a component and the forms of the browser, the form-associated custom elements: the part of a
 * `ControlValueAccessor` of Angular the browser asks for, nothing more.
 *
 * A host directive: declared in the `hostDirectives` of the `@WebComponent` of the component, it declares the form
 * callbacks the browser calls on a form-associated element, which makes the class form-associated and which the
 * component forwards to it. The component keeps it in a field, gives it its value and its own validators in `onInit`, as
 * a native field has its `required` or `minlength`, and reads `disabled`. The field is not named `form`, which is the
 * property where a native field has its `<form>`. The states and the validators of the code using the component
 * (touched, dirty, the errors of a form) are `FormFieldDirective`'s, which that code applies, on the component as on a
 * native field. The native field inside the component takes the name and the description of the component and its state
 * not valid, for the assistive technologies, which read that one (see `FieldNaming`), and Enter in an `<input>` of text
 * inside it submits the form. On the server there are no effects nor events: it gives the form and the field nothing
 * there.
 *
 * @example
 * ```ts
 * \@WebComponent({ selector: 'ex-rating-input', hostDirectives: [FormAssociatedDirective], templateUrl: './rating-input.html' })
 * export class RatingInputComponent extends CustomElement {
 *   \@Model(0)
 *   public accessor value!: ModelSignal<number>;
 *   public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;
 *
 *   public onInit(): void {
 *     this.control.setValue(this.value, value => value ? String(value) : null);
 *     this.control.setValidators([value => value ? undefined : { valueMissing: 'Choose a rating.' }]);
 *   }
 * }
 * ```
 */
@Directive({
  selector: 'formAssociated'
})
export class FormAssociatedDirective extends CustomDirective<HTMLElement> {
  /**
   * The name of the field for the screen readers, written as `aria-label` on the native field inside the component: an
   * input the component exposes (`properties: ['aria-label', 'aria-description']`), or reads to show the text. It wins over
   * the `<label>` of the page, as in HTML; an `aria-label` the template of the component writes on the field wins over it.
   */
  @Property<Aliased<InputSignal<string>, 'aria-label'>>('', { alias: 'aria-label' })
  public accessor ariaLabel!: Aliased<InputSignal<string>, 'aria-label'>;
  /**
   * What the screen readers read after the name, as the error of the field: written as `aria-description`, as
   * {@link ariaLabel} is.
   */
  @Property<Aliased<InputSignal<string>, 'aria-description'>>('', { alias: 'aria-description' })
  public accessor ariaDescription!: Aliased<InputSignal<string>, 'aria-description'>;
  /**
   * Whether the form, a `<fieldset disabled>` holding the element or its own `disabled` attribute disables it, as
   * `formDisabledCallback` says: the template of the component binds it (`disabled="{control.disabled()}"`).
   */
  public readonly disabled: ReadonlySignal<boolean>;
  /**
   * The errors the validators of the component find, the ones of `setValidators`: its own constraints, as the
   * `required` of a native field. None while the browser leaves the component out of the validation (see
   * {@link willValidate}), as the `validationMessage` of a disabled or read-only native field. The errors of the code
   * using the component join them through `setCustomErrors`.
   */
  public readonly errors: ReadonlySignal<readonly FormError[]>;
  /**
   * The signal behind `disabled`.
   */
  private readonly _disabled = signal(false);
  /**
   * Whether the element has the `readonly` attribute, which leaves it out of the validation with no callback telling it.
   */
  private readonly _readonly = signal(false);
  /**
   * Follows the `readonly` attribute, created with the first render: the DOM of the server has no observer.
   */
  private _observer?: MutationObserver;
  /**
   * The signal behind `errors`.
   */
  private readonly _errors = signal<readonly FormError[]>(NO_FORM_ERRORS);
  /**
   * The validators of the component.
   */
  private readonly _validators = signal<readonly FormValidator[]>(NO_FORM_VALIDATORS);
  /**
   * What last told that the component changed (see `_edited`): an event of the user, or an object of each `update`. Read
   * with the value, so that the validators run again for what no signal tells, as a list changed in place.
   */
  private readonly _edit = signal<object>({});
  /**
   * The errors the validators of the component find in its value now.
   *
   * N.B. Deliberate: a computed signal, so that a change runs the validators once: `_edited` asks for their errors at the
   * event, `FormFieldDirective` calling it too, and the effect later, in a microtask. Do not call them from `_update`.
   */
  private readonly _found = computed(() => findFormErrors(this._validators(), this.source?.()));
  /**
   * The errors the code using the component gives it, after its own ones (see `setCustomErrors`).
   *
   * N.B. Deliberate: a plain field, not a signal. `setCustomErrors` writes the validity at once, so nothing has to
   * follow it: as a signal, the effect of the component would run its validators again at each change, and the effect
   * of `FormFieldDirective` setting it would read it back in its own run. Do not make it a signal.
   */
  private _customErrors: readonly FormError[] = NO_FORM_ERRORS;
  /**
   * Gives the element of the shadow root the browser shows the message on, if any (see `_giveAnchor` without it).
   */
  private _anchor?: (() => HTMLElement | undefined);
  /**
   * The `ElementInternals` of the element, `undefined` until attached, `null` where the DOM has none.
   */
  private _internals?: ElementInternals | null;
  /**
   * The signal whose value goes to the form, `null` until `setValue` is called, and again once the component is
   * destroyed (`onDestroy`). A signal itself, so that what reads the value before the component gives it
   * (`FormFieldDirective` starting first, a component hydrated later) follows it once given.
   */
  private readonly _source = signal<FormValueSource<unknown> | null>(null);
  /**
   * The value the reset of the form writes back: the one of the signal when `setValue` was first given it, until
   * `setInitialValue` gives another.
   */
  private _initial: unknown = undefined;
  /**
   * The signal whose first value `_initial` holds: given again at a connection after a removal, as `onInit` does, it
   * keeps that value, as a native field moved keeps its default value.
   */
  private _initialSource: FormValueSource<unknown> | null = null;
  /**
   * Whether the value is converted for the form: the restoration of the browser is then left to the component.
   */
  private _converts = false;
  /**
   * Converts the value for the form, the one given to `setValue`, if any.
   */
  private _transform: ((value: never) => FormValue) | undefined = undefined;
  /**
   * Hears the `input` and `change` of the element (see `_edited`), in the capture phase, which comes first on the element
   * itself and before the form, where the event bubbles later.
   *
   * N.B. Deliberate: added to the element by `afterRender` instead of `@HostListener`, whose code (the key events, the
   * listeners shared by the window and the document) would come with every component being a field. It is never removed,
   * the element holding the directive anyway, and the one added again at a later connection is the same.
   */
  private readonly _onEdit = (event: Event): void => this._edited(event);
  /**
   * Hears the `invalid` of the element (see `_giveAnchor`), added as `_onEdit` is.
   */
  private readonly _onInvalid = (): void => this._giveAnchor();
  /**
   * Submits the form for Enter in an `<input>` of text inside the component, added as `_onEdit` is: the browser does it
   * only for the fields of the form itself. Not for an element given to the slots, which is one of them or a component
   * hearing Enter itself, nor for a field with a form of its own inside the shadow root.
   *
   * N.B. Deliberate: at `keypress`, the event the browsers submit at, which does not come after a `keydown` the component
   * prevents (the option of a menu chosen with Enter) nor for the Enter confirming a word being composed. In a task, as
   * any listener may still prevent the event, and the effects then have given the form the value of the `change` the
   * browser dispatches after it.
   */
  private readonly _onKeypress = (event: KeyboardEvent): void => {
    const { element } = this;
    const path = event.composedPath();
    const field = path[0];
    if (event.key === 'Enter' && !event.repeat && isTextInput(field) && !field.form && !path.slice(0, path.indexOf(element)).some(node => element.contains(node as Node))) {
      setTimeout(() => {
        const form = this.internals?.form;
        if (form && !event.defaultPrevented) {
          submitImplicitly(form, element);
        }
      });
    }
  };
  /**
   * Gives the native field inside the component its name, its description and its state not valid.
   */
  private readonly _naming = new FieldNaming();
  /**
   * Whether the labels of the page are read: from the task after the first render on. While the page is being rendered
   * each change of it makes the browser search the labels again, for each field.
   */
  private _readsLabels = false;
  /**
   * Gives the native field its name, its description and its state again: the labels of the page may have changed, and
   * the field may have been rendered after the validity was written. Called in a task after the first render, and at the
   * `focusin` of the element, added as `_onEdit` is.
   *
   * N.B. Deliberate: read at the first render and at each focus, instead of observing the page: a `<label>` rendered
   * later names the field before it is read.
   */
  private readonly _name = (): void => untracked(() => {
    this._readsLabels = true;
    this._describe(this._errors(), this._findAnchor());
  });

  /**
   * The `ElementInternals` of the element, attached once by the directive: the object of the browser itself, for what
   * the directive does not cover (`form`, `labels`, `states`, `role` and the ARIA properties). The component does not call
   * `attachInternals()`, which throws a second time. On the server it writes nothing in the HTML: the role, the
   * states and the rest come when the component hydrates. `null` in a DOM without `ElementInternals`, as happy-dom.
   *
   * @returns The `ElementInternals` of the element, or `null`.
   */
  public get internals(): ElementInternals | null {
    if (this._internals === undefined) {
      this._internals = this.element.attachInternals?.() ?? null;
    }

    return this._internals;
  }

  /**
   * The signal whose value goes to the form, the one given to {@link setValue}: `FormFieldDirective` checks its value.
   * Read in an effect or a computed signal, it is followed: they run again once the component gives it, and at each
   * `input`, `change` and {@link update}, which may tell of a value changed in place.
   *
   * @returns The signal, `null` before `setValue`.
   */
  public get source(): FormValueSource<unknown> | null {
    this._edit();
    return this._source();
  }

  /**
   * Creates the directive, exposing its signals without their `set` (see `Signal.asReadonly`).
   */
  constructor() {
    super();
    this.disabled = this._disabled.asReadonly();
    this.errors = this._errors.asReadonly();
  }

  /**
   * Starts giving the form the value and the validity, once the component has given its value and its validators in its
   * `onInit`: one effect, writing the value of the signal, then the errors of the validators for it and the validity of
   * the form, the own errors and the custom ones together. The value is written first, so that the form never holds the
   * previous value with the validity of the new one. Disposed with the element.
   *
   * N.B. Deliberate: one effect for the value and the validity, instead of one for each, saving its watcher; it
   * reads no signal after writing it (`errors` is passed on, not read back), which a computed signal cannot do. Do not split it, nor read `_errors` in it.
   */
  public afterRender(): void {
    this._followReadonly();
    this.element.addEventListener('input', this._onEdit, true);
    this.element.addEventListener('change', this._onEdit, true);
    this.element.addEventListener('invalid', this._onInvalid);
    this.element.addEventListener('focusin', this._name);
    this.element.addEventListener('keypress', this._onKeypress, true);
    this.effect(() => this._update());
    // In a task: a `<label>` written after the component does not exist yet
    setTimeout(this._name);
  }

  /**
   * Forgets the signal of `setValue` once the component is destroyed, so that it gives it again when connected again:
   * here rather than with the effect, which a first render throwing never starts.
   */
  public onDestroy(): void {
    this._source.set(null);
  }

  /**
   * Gives the form the value of a signal, a `signal` or a model, followed by the effect `afterRender` starts
   * (`ElementInternals.setFormValue`): the form sends it under the `name` of the element, and `FormData` holds it. The
   * value the signal has now is the initial one, which the reset of the form writes back (see {@link setInitialValue}),
   * kept when the same signal is given again at a later connection; the restoration of the browser writes the value it
   * gives back.
   *
   * A field has one value: call it once, in `onInit` of the component, before the effect starts, as a two-way binding
   * names its field once. Connected again, the component calls it again, the directive having forgotten it.
   *
   * @param source - The signal whose value goes to the form.
   * @param transform - Converts the value for the form, required when it is not a text, a `File`, a `FormData` or
   *   `null`.
   * @throws When the component already gives its form the value of a signal.
   */
  public setValue<Value extends FormValue>(source: FormValueSource<Value>): void;
  public setValue<Value>(source: FormValueSource<Value>, transform: (value: Value) => FormValue): void;
  public setValue<Value>(source: FormValueSource<Value>, transform?: (value: Value) => FormValue): void {
    if (untracked(this._source)) {
      throw new Error('FormAssociatedDirective.setValue() was already called: a field gives its form the value of one signal, set once');
    }

    this._source.set(source as FormValueSource<unknown>);
    if (source !== this._initialSource) {
      this._initialSource = source as FormValueSource<unknown>;
      this._initial = untracked(source);
    }

    this._converts = !!transform;
    this._transform = transform as ((value: never) => FormValue) | undefined;
  }

  /**
   * Sets the value the reset of the form writes back, as the `defaultValue` of a native field: the data arrived once the
   * form was rendered, or the ones just saved. Called after {@link setValue}, by the component or by the code using it;
   * the value the field has now, and whether the user changed it, stay as they are.
   *
   * N.B. Deliberate: never taken from the changes of the signal, which do not tell the data loaded from what the user
   * chose in a component dispatching no `input`: the reset of such a component would undo nothing.
   *
   * @param value - The value, as the signal given to {@link setValue} holds it, before its conversion for the form.
   */
  public setInitialValue(value: unknown): void {
    this._initial = value;
  }

  /**
   * Creates what `FormFieldDirective` works on for this component, which it asks for by the name of this method.
   *
   * N.B. Deliberate, to keep the bundle small: created here, neither this class nor `ComponentFieldTarget` reaches an
   * application whose fields are all native ones.
   *
   * @returns The target.
   */
  public _createFieldTarget(): FormFieldTarget {
    return new ComponentFieldTarget(this);
  }

  /**
   * Sets the validators of the component, its own constraints, as a native field has `required` or `minlength`. Each
   * one receives the value of the signal of {@link setValue}, and returns its errors by name with their message, or
   * `undefined` when the value passes; the signals they read are followed. With errors, the element is `:invalid`,
   * blocks the submission of the form, answers `checkValidity()` and `reportValidity()`, and the browser shows the message
   * of the first one on the anchor.
   *
   * Each call replaces the validators set before, as Angular's `setValidators`; an empty list removes them.
   *
   * @param validators - The validators, in the order their messages are chosen; none removes the ones set before.
   * @param anchor - Returns the element of the shadow root the browser shows the message on, moving the focus to it,
   *   followed until it exists. When it is missing, or returns `undefined` or an element the component no longer holds,
   *   the element is the host if it takes the focus itself, by its `tabindex` or `delegatesFocus`, else the first one the
   *   component shows taking it, slotted ones included, when the browser finds the component invalid.
   */
  public setValidators(validators: readonly FormValidator[], anchor?: () => HTMLElement | undefined): void {
    this._anchor = anchor;
    this._validators.set(validators.length ? validators : NO_FORM_VALIDATORS);
  }

  /**
   * Sets the errors the code using the component finds, which join its own ones in the validity of the form, as
   * `setCustomValidity()` does for a native field: `FormFieldDirective` gives the errors of its validators here.
   *
   * @param errors - The errors, none to remove them.
   */
  public setCustomErrors(errors: readonly FormError[]): void {
    this._customErrors = errors;
    // Called from the effect of FormFieldDirective, which must not follow the own errors nor the anchor through it
    untracked(() => this._validate(this._errors()));
  }

  /**
   * Gives the form the value and the validity the component has now, instead of in the microtask the effect runs in:
   * called at each `input` and `change` the component dispatches, before any other listener, so that the ones of the
   * form find the value the user chose in `FormData` and `checkValidity()`. A component telling the change with another
   * event calls it before dispatching it.
   */
  public update(): void {
    this._edited({});
  }

  /**
   * Gives the form the value and the validity the component has now, running its validators again once for each edit:
   * the directive and `FormFieldDirective` both hear an event, either of them first.
   *
   * N.B. Deliberate: also for an event of an element inside the component, though the handler of the component, coming
   * later, may change the value and have them run again: a validator may read that element, whose `validity.badInput` (the
   * letters typed in a number field) changes with no value telling it.
   *
   * @param edit - The event telling the change, or a new object when there is none.
   */
  public _edited(edit: object): void {
    // The event may be dispatched inside an effect, which must not follow what is read here
    untracked(() => {
      this._edit.set(edit);
      this._update();
    });
  }

  /**
   * Tells whether the browser validates the component, as `willValidate` of a native field: not while it is
   * {@link disabled} nor while it has the `readonly` attribute. Read in an effect or a computed signal, it is followed.
   *
   * @returns `true` when the component is validated.
   */
  public willValidate(): boolean {
    this._readonly();
    return !this._disabled() && (this.internals?.willValidate ?? true);
  }

  /**
   * Called when the browser disables or enables the element (the form, a `<fieldset disabled>`, its own `disabled`
   * attribute), forwarded by the component: sets the value {@link disabled} reads.
   *
   * @param disabled - Whether the element is disabled.
   */
  public formDisabledCallback(disabled: boolean): void {
    this._disabled.set(disabled);
  }

  /**
   * Called when the form is reset, forwarded by the component: writes back into the signal given to {@link setValue} the
   * value it had then, or the one of {@link setInitialValue}. A component declaring its own `formResetCallback` calls this
   * one.
   */
  public formResetCallback(): void {
    untracked(this._source)?.set(this._initial);
  }

  /**
   * Called when the browser gives the element back a value, forwarded by the component: going back in the history to the
   * page (`'restore'`), or filling the form with what it remembers (`'autocomplete'`). Writes the value into the signal
   * given to {@link setValue} when it goes to the form as it is: a value converted for the form cannot be turned back
   * here, so a component converting it declares its own `formStateRestoreCallback`, converting the value back.
   *
   * @param state - The value the component gave the form, or the one the browser fills in.
   * @param _mode - Why the browser gives it back.
   */
  public formStateRestoreCallback(state: FormValue, _mode: 'autocomplete' | 'restore'): void {
    const source = untracked(this._source);
    if (source && !this._converts) {
      source.set(state);
    }
  }

  /**
   * Gives the form the value of the signal, then the errors of the validators for it and the validity, none while the
   * browser does not validate the component: the run of the effect `afterRender` starts, and of `_edited`.
   */
  private _update(): void {
    const source = this._source();
    const value = source?.();
    this._writeValue(source, value);
    const errors = this.willValidate() ? this._found() : NO_FORM_ERRORS;
    this._errors.set(errors);
    this._validate(errors);
  }

  /**
   * Gives the validity of the component to the form, and to the native field inside it with its name and its description,
   * whose inputs the effect calling it follows.
   *
   * @param own - The errors of the validators of the component.
   */
  private _validate(own: readonly FormError[]): void {
    const anchor = this._findAnchor();
    this._writeValidity(own, anchor);
    this._describe(own, anchor);
  }

  /**
   * Gives the native field inside the component its name, its description and its state not valid.
   *
   * @param own - The errors of the validators of the component.
   * @param anchor - The anchor the component gives, if any.
   */
  private _describe(own: readonly FormError[], anchor: HTMLElement | undefined): void {
    const { internals } = this;
    const labels = this._readsLabels && internals?.labels || [];
    this._naming.update(this.element, internals, anchor, this.ariaLabel(), this.ariaDescription(), labels as ArrayLike<Element>, this._isInvalid(own));
  }

  /**
   * Tells whether the component has errors, its own or the ones given to {@link setCustomErrors}.
   *
   * @param own - The errors of the validators of the component.
   * @returns `true` when it has any.
   */
  private _isInvalid(own: readonly FormError[]): boolean {
    return own.length + this._customErrors.length > 0;
  }

  /**
   * Follows the `readonly` attribute of the element, again at each connection.
   */
  private _followReadonly(): void {
    const { element } = this;
    const read = () => this._readonly.set(element.hasAttribute('readonly'));
    read();
    this._observer ??= new MutationObserver(read);
    this._observer.observe(element, { attributes: true, attributeFilter: ['readonly'] });
  }

  /**
   * Finds the anchor the component gives, while it holds it: an element its template has just removed is still the one
   * of a query until the query finds the next, and the browser throws for an anchor outside of the component.
   *
   * @returns The anchor, `undefined` when the component gives none or no longer holds it.
   */
  private _findAnchor(): HTMLElement | undefined {
    const anchor = this._anchor?.();
    return anchor && holdsElement(this.element, anchor) ? anchor : undefined;
  }

  /**
   * Chooses the element the browser shows the message on when the component gives none and the host takes no focus: the
   * browser then blocks the submission showing nothing, but for a line in the console. Called at the `invalid` event,
   * which the browser dispatches before moving the focus, rather than with the validity, since what takes the focus
   * changes with what the component renders and shows. A component writing its validity on `internals` itself keeps it.
   */
  private _giveAnchor(): void {
    const { element } = this;
    const own = untracked(this._errors);
    if (!this._isInvalid(own) || element.shadowRoot?.delegatesFocus || element.hasAttribute('tabindex') || untracked(() => this._findAnchor())) {
      return;
    }

    const anchor = findFocusable(element);
    if (anchor) {
      this._writeValidity(own, anchor);
    }
  }

  /**
   * Gives the form the value, converted when asked, where the DOM has `ElementInternals` and `setValue` gave a signal.
   *
   * @param source - The signal of `setValue`, `null` before it is called.
   * @param value - The value of the signal.
   */
  private _writeValue(source: FormValueSource<unknown> | null, value: unknown): void {
    if (source) {
      this.internals?.setFormValue(this._transform ? this._transform(value as never) : value as FormValue);
    }
  }

  /**
   * Gives the form the validity of the component, its own errors then the custom ones, where the DOM has
   * `ElementInternals`. Reads no signal: the caller gives what it read.
   *
   * @param own - The errors of the validators of the component.
   * @param anchor - The element the browser shows the message on, `undefined` for the host.
   */
  private _writeValidity(own: readonly FormError[], anchor: HTMLElement | undefined): void {
    const internals = this.internals;
    if (internals) {
      writeFormValidity(internals, joinFormErrors(own, this._customErrors), anchor);
    }
  }
}
