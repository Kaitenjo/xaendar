import { membersOf } from '@xaendar/internals/dom';
import { signal } from '@xaendar/reactivity';
import type { FormError } from '../../types/form-error.type';
import type { FormFieldTarget } from '../../types/form-field-target.type';
import type { NativeFormField } from '../../types/native-form-field.type';
import { isSameRadioGroup, readNativeErrors, readNativeValue, validityMessage } from '../../utils/form-field/form-field.utils';

/**
 * What is observed on a native field, changing its value or its validity without an event. The attributes: the value, the
 * checked state and the option selected a template binds (written as attributes, which a field the user did not edit
 * follows), the name, which makes the group of a radio, the constraints, and the ones leaving it out of the validation.
 * The content: the options of a `<select>` with their attributes and their text, and the text of a `<textarea>`, which may
 * come later; an `<input>` has none.
 */
const FIELD_OPTIONS: MutationObserverInit = {
  attributes: true,
  attributeFilter: ['value', 'checked', 'selected', 'name', 'required', 'min', 'max', 'minlength', 'maxlength', 'pattern', 'step', 'type', 'multiple', 'disabled', 'readonly'],
  childList: true,
  characterData: true,
  subtree: true
};

/**
 * What is observed on a `<fieldset>` holding the field: its `disabled` attribute leaves the field out of the validation.
 */
const FIELDSET_OPTIONS: MutationObserverInit = { attributes: true, attributeFilter: ['disabled'] };

/**
 * The properties holding the value of a native field, in each form it is written, which code writes with no event nor
 * mutation telling it.
 */
const VALUE_PROPERTIES = ['value', 'valueAsNumber', 'valueAsDate', 'checked', 'files', 'selectedIndex'];

/**
 * The radios followed, by the document or the shadow root holding them: what changes one of them changes the value of its
 * whole group, while the browser tells nobody of the one it unchecks.
 */
const RADIOS = new WeakMap<Node, Set<NativeFieldTarget>>();

/**
 * A native field as `FormFieldDirective` works on it: an `<input>`, a `<select>` or a `<textarea>`. It has no signal of
 * its own, so one counts what may have changed it, and the value is read at each validation that follows: when it starts,
 * on the `input` and `change` events of the user, after the reset of its form and whenever the code writes it; its own
 * errors are the ones of its constraints (`required`, `minlength`, `type="email"`…), and the errors of the validators
 * become its custom error, the only one a native field takes. It has no custom states: CSS has `:user-invalid` for it.
 *
 * Its validity has no signal either: it is read again, with the value, at each event of the user, after the reset, when
 * an attribute changing them changes (a binding writing the value, a constraint, `disabled` on the field or on a
 * `<fieldset>` holding it when the directive started), when the options of a `<select>` or the text of a `<textarea>`
 * change, and when code writes one of its `VALUE_PROPERTIES`. A radio has the value of its group (see `readNativeValue`):
 * it is read again when the user chooses another radio of the group, and when any of this changes another one the
 * directive is applied to, or that one is rendered or removed. What code changes in another way, by a method (`stepUp()`,
 * `setRangeText()`) or on an option (`option.selected`), is read at the next of them: the code dispatches an `input`.
 */
export class NativeFieldTarget implements FormFieldTarget, EventListenerObject {
  /**
   * Counts what may have changed the field, read with its value and its validity, so that the validation follows it.
   */
  private readonly _reads = signal(0);
  /**
   * Follows the attributes and the content changing the value or the validity of the field.
   */
  private readonly _observer: MutationObserver;
  /**
   * The document or the shadow root listened to for the events of the other radios of the group, `null` for another
   * field, or while the radio is not followed.
   */
  private _group: Node | null = null;
  /**
   * Whether the user changed the value since the last reset.
   */
  private _changed = false;
  /**
   * The field.
   */
  private readonly _field: NativeFormField;
  /**
   * Validates the field at once.
   */
  private readonly _validate: () => void;

  /**
   * Takes a native field and follows it: a directive starts before its element renders its content, the options of a
   * `<select>` and the text of a `<textarea>` included.
   *
   * @param field - The field.
   * @param validate - Validates the field at once, called when the user chooses another radio of its group: the
   *   listeners of the form find the validity of each one.
   */
  constructor(field: NativeFormField, validate: () => void) {
    this._field = field;
    this._validate = validate;
    this._observer = new MutationObserver(() => this._read());
    this._follow();
  }

  /**
   * The form owning the field now, as the browser tells it: the one holding it, or the one its `form` attribute names.
   *
   * @returns The form, `null` when none owns it.
   */
  public get form(): HTMLFormElement | null {
    return this._field.form;
  }

  /**
   * Gives the value of the field now, as `readNativeValue` reads it.
   *
   * @returns The value.
   */
  public value(): unknown {
    this._reads();
    return readNativeValue(this._field);
  }

  /**
   * Tells whether the browser validates the field (`willValidate`): not when it is disabled, by its own attribute or by
   * a `<fieldset disabled>`, nor when it is read-only.
   *
   * @returns `true` when the field is validated.
   */
  public willValidate(): boolean {
    this._reads();
    return this._field.willValidate;
  }

  /**
   * Gives the error of the constraints of the field, with the message of the browser.
   *
   * @returns The error, none when its constraints pass.
   */
  public ownErrors(): readonly FormError[] {
    this._reads();
    return readNativeErrors(this._field);
  }

  /**
   * Gives the field the first of the errors as its custom error (see `validityMessage`, the field reading an empty
   * message as no error), or none.
   *
   * @param errors - The errors of the validators.
   */
  public setCustomErrors(errors: readonly FormError[]): void {
    this._field.setCustomValidity(errors.length ? validityMessage(errors) : '');
  }

  /**
   * Reads the value the user wrote: any event of the field counts as a change, even to the same value.
   */
  public edited(): void {
    this._changed = true;
    this._readField();
  }

  /**
   * Tells whether the user changed the value.
   *
   * @returns `true` once the user changed it.
   */
  public changed(): boolean {
    return this._changed;
  }

  /**
   * Reads the value the reset of the form left, no longer changed by the user.
   */
  public reset(): void {
    this._changed = false;
    this._readField();
  }

  /**
   * Takes the choice of another radio of the group, whose value the field has, and validates it, before the listeners
   * inside the root.
   *
   * @param event - An `input` or a `change` of the document or the shadow root holding the field.
   */
  public handleEvent(event: Event): void {
    const radio = event.target as HTMLInputElement;
    const field = this._field as HTMLInputElement;
    if (radio !== field && isSameRadioGroup(field, radio)) {
      this.edited();
      this._validate();
    }
  }

  /**
   * Stops following the field and the radios of its group, giving the field its own properties back.
   */
  public destroy(): void {
    this._observer.disconnect();
    for (const name of VALUE_PROPERTIES) {
      Reflect.deleteProperty(this._field, name);
    }

    const root = this._group;
    if (root) {
      root.removeEventListener('input', this, true);
      root.removeEventListener('change', this, true);
      RADIOS.get(root)!.delete(this);
      this._group = null;
      // Read once the element is removed, which follows
      queueMicrotask(() => this._readGroup(root));
    }
  }

  /**
   * Stops following the field while the component holding it is out of the document, as `destroy` does: neither a
   * `<fieldset>` nor the root of the group, which may stay there, holds the field then.
   */
  public suspend(): void {
    this.destroy();
  }

  /**
   * Follows the field again as the component holding it is inserted again, where it is now (the `<fieldset>`s holding it,
   * the root of its group), and reads it again: its attributes may have changed meanwhile.
   */
  public resume(): void {
    this._follow();
    this._read();
  }

  /**
   * Follows the attributes and the content changing the value or the validity of the field, what code writes in its
   * properties, the `disabled` attribute of the `<fieldset>`s holding it, and, for a radio, the changes of the other
   * radios of its root.
   */
  private _follow(): void {
    const field = this._field;
    this._observer.observe(field, FIELD_OPTIONS);
    for (const name of VALUE_PROPERTIES) {
      if (name in field) {
        this._followProperty(name);
      }
    }

    for (let fieldset = membersOf(field.parentElement)?.closest('fieldset'); fieldset; fieldset = membersOf(fieldset.parentElement)?.closest('fieldset')) {
      this._observer.observe(fieldset, FIELDSET_OPTIONS);
    }

    if (field.type === 'radio') {
      this._followGroup(field.getRootNode());
    }
  }

  /**
   * Follows the other radios of a root, and reads the field again once the template rendered the ones after it, with the
   * others of its group when it changes them: one chosen gives them its value, one `required` makes them so.
   *
   * @param root - The document or the shadow root holding the field.
   */
  private _followGroup(root: Node): void {
    this._group = root;
    root.addEventListener('input', this, true);
    root.addEventListener('change', this, true);
    const radios = RADIOS.get(root);
    radios ? radios.add(this) : RADIOS.set(root, new Set([this]));
    const field = this._field as HTMLInputElement;
    queueMicrotask(() => field.checked || field.required ? this._read() : this._readField());
  }

  /**
   * Reads the field again each time code writes one of its properties: a directive writing the value from a signal, a
   * listener formatting what the user typed, the files dropped on the page.
   *
   * N.B. Deliberate: an accessor on the field itself, calling the one of its class, since the browser tells nobody of a
   * property written. Without it the field stays wrong until the user edits it, and the order of the directives of an
   * element, or of a listener and the directive, changes what the validators see. It reads no signal, so the effect
   * writing the property follows nothing of the directive.
   *
   * @param name - The name of the property.
   */
  private _followProperty(name: string): void {
    const field = this._field;
    Object.defineProperty(field, name, {
      configurable: true,
      enumerable: true,
      get: () => Reflect.get(Object.getPrototypeOf(field), name, field),
      set: (value: unknown) => {
        Reflect.set(Object.getPrototypeOf(field), name, value, field);
        this._read();
      }
    });
  }

  /**
   * Does nothing: a native field has no custom states.
   *
   * @param _state - The name of the state.
   * @param _on - Whether the field has it.
   */
  public writeState(_state: string, _on: boolean): void {
    // CSS has :user-invalid for a native field
  }

  /**
   * Tells that the value or the validity of the field may have changed, with the ones of its group for a radio.
   */
  private _read(): void {
    this._group ? this._readGroup(this._group) : this._readField();
  }

  /**
   * Tells that the value or the validity of the field alone may have changed.
   */
  private _readField(): void {
    this._reads.update(reads => reads + 1);
  }

  /**
   * Tells that the group of the radio may have changed: to each radio followed with its name, of any form, since one
   * removed no longer has its own.
   *
   * @param root - The document or the shadow root holding the group.
   */
  private _readGroup(root: Node): void {
    const name = this._field.name;
    for (const radio of RADIOS.get(root)!) {
      if (radio._field.name === name) {
        radio._readField();
      }
    }
  }
}
