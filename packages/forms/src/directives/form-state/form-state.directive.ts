import { _DEV_MODE, _getAppliedDirectives, CustomDirective, Directive, HostListener, Property, type InputSignal } from '@xaendar/core';
import { membersOf } from '@xaendar/internals/dom';
import type { ReadonlySignal } from '@xaendar/reactivity';
import { signal, untracked } from '@xaendar/reactivity';
import type { FormError } from '../../types/form-error.type';
import type { FormSendErrors } from '../../types/form-send-errors.type';
import type { FormSend } from '../../types/form-send.type';
import { findFocusable, isNativeFormField, NO_FORM_ERRORS } from '../../utils/form-field/form-field.utils';
import type { FormFieldDirective } from '../form-field/form-field.directive';

/**
 * Finds the `FormFieldDirective` applied to a field of the form.
 *
 * N.B. Deliberate, to keep the bundle small: told by its method, never by its class, which would be linked in the
 * applications whose forms have native constraints alone.
 *
 * @param element - The field.
 * @returns The directive, `undefined` when none is applied.
 */
function findFormField(element: Element): FormFieldDirective | undefined {
  return _getAppliedDirectives(element, CustomDirective)?.find(directive => 'markAsTouched' in directive) as FormFieldDirective | undefined;
}

/**
 * Moves the focus to a field, as the browser does to the first invalid one of a form: to the field itself when it takes
 * the focus, else to the first element inside it that does.
 *
 * @param field - The field.
 */
function focusField(field: Element | undefined): void {
  if (field) {
    (isNativeFormField(field) || field.shadowRoot?.delegatesFocus || field.hasAttribute('tabindex') ? field as HTMLElement : findFocusable(field))?.focus();
  }
}

/**
 * Submits a `<form>` and shows the errors the server found, as the code of each form would otherwise do by hand.
 *
 * A submission marks every field with `@@formField` as touched, so that the page shows their errors, then asks the
 * browser for the validity of the form: with a field invalid it stops there, the message of the browser on the first one,
 * and no listener of `submit` of the template is called. With `novalidate` on the form the submission is stopped all the
 * same and the first invalid field takes the focus, without the message. A form whose fields are valid calls `send`, one
 * submission at a time; the errors it answers with go to the fields they name, the others to `errors`.
 *
 * A button with `formnovalidate` skips the validation, as in HTML, and touches no field; one with
 * `formmethod="dialog"`, which closes the dialog holding the form, sends nothing. Without `send` the browser submits the
 * valid form.
 *
 * @example
 * ```html
 * @import { FormFieldDirective, FormStateDirective } from '@xaendar/forms'
 *
 * <form #signup @@formState(send="{save}")>
 *   <input name="email" @@formField(validators="{checks}") />
 *   <button disabled="{ state()?.submitting() }">Sign up</button>
 * </form>
 * ```
 */
@Directive({
  selector: 'formState'
})
export class FormStateDirective extends CustomDirective<HTMLFormElement> {
  /**
   * Sends the values of the form, called once its fields are valid: a function, not a call (`send="{save}"`), so an arrow
   * function in a field of the component, a method losing its `this`. It answers with the errors the server found, by the
   * `name` of the field, or with nothing. When it throws the error is reported as any other one of the page, and the
   * form stays as it was: catch it to tell the user.
   */
  @Property<InputSignal<FormSend | undefined>>(undefined)
  public accessor send!: InputSignal<FormSend | undefined>;
  /**
   * Whether `send` has not answered yet: the submissions meanwhile are ignored.
   */
  public readonly submitting: ReadonlySignal<boolean>;
  /**
   * Whether the user changed nothing in the form since it was rendered, reset or accepted by `send`: any `input` or
   * `change` of an element inside the form counts, as the search box of a component, and none of a field outside, which
   * names the form in its `form` attribute.
   */
  public readonly pristine: ReadonlySignal<boolean>;
  /**
   * The errors `send` answered with that no field shows: under a name that is the one of no field with `@@formField`, as
   * a login refused, or of one the browser does not validate. They block no submission, and go at the next change of the
   * form, submission or reset.
   */
  public readonly errors: ReadonlySignal<readonly FormError[]>;
  /**
   * The signal behind `submitting`.
   */
  private readonly _submitting = signal(false);
  /**
   * The signal behind `pristine`.
   */
  private readonly _pristine = signal(true);
  /**
   * The signal behind `errors`.
   */
  private readonly _errors = signal<readonly FormError[]>(NO_FORM_ERRORS);
  /**
   * Whether the form has `novalidate` in the template: no message of the browser.
   */
  private _silent = true;
  /**
   * Counts the changes of the user, to tell whether there was any while `send` was working.
   */
  private _edits = 0;
  /**
   * Whether the answer of `send` no longer matters, the form having been reset or removed meanwhile.
   */
  private _stale = false;

  /**
   * Creates the directive, exposing its signals without their `set`.
   */
  constructor() {
    super();
    this.submitting = this._submitting.asReadonly();
    this.pristine = this._pristine.asReadonly();
    this.errors = this._errors.asReadonly();
  }

  /**
   * Turns the validation of the browser off, which dispatches no `submit` while a field is invalid: the directive asks
   * for it at the submission. Not on the server, whose HTML the browser validates until it hydrates.
   *
   * @throws In development, when the element is not a `<form>`.
   */
  public onInit(): void {
    const form = membersOf(this.element);
    if (_DEV_MODE && form.localName !== 'form') {
      throw new Error(`FormStateDirective is applied to <${form.localName}>: it works on a <form>`);
    }

    // The DOM of the server has none
    if (typeof MutationObserver !== 'undefined') {
      this._silent = form.hasAttribute('novalidate');
      form.setAttribute('novalidate', '');
    }
  }

  /**
   * Takes a submission of the form before the listeners of the template, which are called only when it goes on.
   *
   * @param event - The event: one a component inside the form dispatches with the same name is not the form's.
   */
  @HostListener('submit', { capture: true })
  private _submit(event: SubmitEvent): void {
    // The event may be dispatched inside an effect, which must not follow what is read here
    if (event.target === this.element && !untracked(() => this._start(event))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  /**
   * Validates the form and sends it.
   *
   * @param event - The `submit`.
   * @returns `false` to stop the submission: another one is being sent, or a field is invalid.
   */
  private _start(event: SubmitEvent): boolean {
    // happy-dom gives the form itself for a requestSubmit() without a button, where the browser gives null
    const button = event.submitter === this.element ? null : event.submitter as HTMLButtonElement | null;
    const closes = button?.formMethod === 'dialog';
    if (this._submitting() && !closes) {
      return false;
    }

    // The server decides again: an error left on a field not changed since would block the form for good
    this._errors.set(NO_FORM_ERRORS);
    const validated = !button?.formNoValidate;
    for (const element of membersOf(this.element).elements) {
      const field = findFormField(element);
      field?.setErrors(NO_FORM_ERRORS);
      if (validated) {
        field?.markAsTouched();
      }
    }

    if (validated && !this._check()) {
      return false;
    }

    const send = this.send();
    if (send && !closes) {
      event.preventDefault();
      void this._send(send, event, button, validated && !this._silent);
    }

    return true;
  }

  /**
   * Asks the browser for the validity of the form, which shows its message on the first invalid field and moves the focus
   * there; with `novalidate` only the focus moves.
   *
   * @returns `true` when every field is valid.
   */
  private _check(): boolean {
    const form = membersOf(this.element);
    if (!this._silent) {
      return form.reportValidity();
    }

    // The browser tells each invalid field in order, also the ones outside the form, which their `form` attribute ties to it
    const invalid = new Array<Element>();
    const listener = (event: Event) => invalid.push(event.target as Element);
    const root = form.getRootNode();
    root.addEventListener('invalid', listener, true);
    form.checkValidity();
    root.removeEventListener('invalid', listener, true);
    focusField(invalid[0]);
    return !invalid.length;
  }

  /**
   * Sends the values of the form and takes the answer.
   *
   * @param send - What sends them.
   * @param event - The `submit`.
   * @param button - The button pressed, whose value goes with the ones of the fields.
   * @param reports - Whether the browser shows the message of a field refused.
   */
  private async _send(send: FormSend, event: SubmitEvent, button: HTMLElement | null, reports: boolean): Promise<void> {
    const edits = this._edits;
    this._stale = false;
    // Read first: a <fieldset> the template disables meanwhile would empty them
    const data = new FormData(this.element, button);
    this._submitting.set(true);
    let answer: FormSendErrors | undefined | void;
    try {
      answer = await send(data, event);
    } finally {
      this._submitting.set(false);
    }

    const refused = Object.entries(answer ?? {}).filter((entry): entry is [string, string] => entry[1] !== undefined);
    if (refused.length) {
      // A <fieldset> disabled while sending is enabled again by an effect: a disabled field takes neither errors nor focus
      await new Promise(resolve => setTimeout(resolve));
      this._refuse(new Map(refused), edits, reports);
    } else if (!this._stale && edits === this._edits) {
      this._pristine.set(true);
      for (const element of membersOf(this.element).elements) {
        findFormField(element)?.markAsPristine();
      }
    }
  }

  /**
   * Gives each error of the server to the fields of its name, and the others to `errors`. The first field refused takes
   * the focus, unless the user is changing the form already.
   *
   * @param refused - The messages, by name.
   * @param edits - The changes of the user when the form was sent.
   * @param reports - Whether the browser shows the message of the field.
   */
  private _refuse(refused: ReadonlyMap<string, string>, edits: number, reports: boolean): void {
    if (this._stale) {
      return;
    }

    const form = membersOf(this.element);
    const shown = new Set<string>();
    let first: Element | undefined;
    for (const element of form.elements) {
      const name = element.getAttribute('name')!;
      const message = refused.get(name);
      const field = message === undefined ? undefined : findFormField(element);
      if (!field) {
        continue;
      }

      field.setErrors([{ name: 'server', message: message! }]);
      field.markAsTouched();
      // A field the browser does not validate, disabled or read-only, shows none
      if (field.errors().length) {
        shown.add(name);
        first ??= element;
      }
    }

    this._errors.set(Array.from(refused, ([name, message]) => ({ name, message })).filter(error => !shown.has(error.name)));
    if (first && edits === this._edits) {
      reports ? form.reportValidity() : focusField(first);
    }
  }

  /**
   * Marks the form changed by the user, before the listeners of the template, and removes its errors.
   */
  @HostListener('input', { capture: true })
  @HostListener('change', { capture: true })
  private _edit(): void {
    this._edits++;
    this._pristine.set(false);
    this._errors.set(NO_FORM_ERRORS);
  }

  /**
   * Makes the form pristine and without errors after its reset, in a task, as `FormFieldDirective` does its fields: a
   * listener called after this one may cancel it.
   *
   * @param event - The event: one of an element inside the form resets nothing.
   */
  @HostListener('reset')
  private _reset(event: Event): void {
    if (event.target === this.element) {
      setTimeout(() => {
        if (!event.defaultPrevented) {
          this._stale = true;
          this._errors.set(NO_FORM_ERRORS);
          this._pristine.set(true);
        }
      });
    }
  }

  /**
   * Forgets the answer of `send` still to come, and gives the form its own validation back.
   */
  public onDestroy(): void {
    this._stale = true;
    if (!this._silent) {
      membersOf(this.element).removeAttribute('novalidate');
    }
  }
}
