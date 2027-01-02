import { _DEV_MODE, _peekInput, CustomDirective, Directive, HostListener, Model, type ModelSignal } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import type { NativeFormField } from '../../types/native-form-field.type';
import { assertFieldModel, FIELD_MODELS, type FieldModel, isEditedField, readField, UNBOUND, writeField, writeServerField } from '../../utils/field-value/field-value.utils';

/**
 * Keeps a native field and a signal on the same value: what the user writes goes into the signal, and what the code
 * writes into the signal goes into the field, whose `value` attribute is only the value it starts from. The name of the
 * model is the property of the DOM it follows: `value` (any text, the `value` of the option of a `<select>` or of the
 * radio chosen), `valueAsNumber` (`null` for an empty field) and `checked`; `values` are the options chosen in a
 * `<select multiple>`, for which the DOM has no such property.
 *
 * A reset of the form gives the signal the value it had when the field was rendered. The server writes that value in
 * the HTML of an `<input>` and of a `<textarea>`; what the user changes before the hydration goes into the signal.
 *
 * @example
 * ```html
 * @import { FieldValueDirective } from '@xaendar/forms'
 *
 * <input @@fieldValue([(value)]="name") />
 * <input type="number" @@fieldValue([(valueAsNumber)]="age") />
 * <input type="checkbox" @@fieldValue([(checked)]="terms") />
 * ```
 */
@Directive({
  selector: 'fieldValue'
})
export class FieldValueDirective<Value extends string | null = string, Values extends readonly string[] = string[]> extends CustomDirective<HTMLElement> {
  /**
   * The text of the field, the value of the option chosen in a `<select>`, or of the radio chosen in its group.
   */
  @Model<ModelSignal<Value>>(UNBOUND)
  public accessor value!: ModelSignal<Value>;
  /**
   * The number the field holds, `null` while it holds none: for the types whose `valueAsNumber` is a number.
   */
  @Model<ModelSignal<number | null>>(UNBOUND)
  public accessor valueAsNumber!: ModelSignal<number | null>;
  /**
   * Whether the checkbox is checked.
   */
  @Model<ModelSignal<boolean>>(UNBOUND)
  public accessor checked!: ModelSignal<boolean>;
  /**
   * The values of the options chosen in a `<select multiple>`.
   */
  @Model<ModelSignal<Values>>(UNBOUND)
  public accessor values!: ModelSignal<Values>;
  /**
   * The document or the shadow root listened to for the resets, `reset` not being composed.
   */
  private _root: Node | null = null;
  /**
   * The name of the model bound.
   */
  private _name!: FieldModel;
  /**
   * The value of the signal when the field was rendered, which the reset of the form gives back.
   */
  private _initial: unknown;
  /**
   * What the field held when it was last read or written: an event finding it there has nothing to tell the signal, which
   * a listener of the template may have written meanwhile.
   */
  private _held: unknown;
  /**
   * Follows the options of a `<select>`, rendered after the directive starts or later.
   */
  private _options: MutationObserver | null = null;
  /**
   * Gives the signal and the field their first value back, once the form has reset its fields.
   */
  private readonly _onReset = (event: Event): void => {
    if (event.target === this._field.form) {
      setTimeout(() => {
        if (!event.defaultPrevented) {
          this._model.set(this._initial);
          this._write();
        }
      });
    }
  };

  /**
   * The field.
   */
  private get _field(): NativeFormField {
    return this.element as NativeFormField;
  }

  /**
   * The model bound.
   */
  private get _model(): ModelSignal<unknown> {
    return this[this._name] as ModelSignal<unknown>;
  }

  /**
   * Gives the field the value of the signal, and follows both from now on. A field the user changed before the directive
   * started, in the HTML of the server, gives its value to the signal instead, once the component is hydrated.
   */
  public onInit(): void {
    const field = this._field;
    const bound = FIELD_MODELS.filter(name => _peekInput(this as Record<FieldModel, ModelSignal<unknown>>, name) !== undefined);
    if (_DEV_MODE) {
      assertFieldModel(field, bound);
    }

    this._name = bound[0];
    this._initial = this._held = untracked(() => this._model());
    // The DOM of the server, which runs neither effects nor listeners
    if (typeof MutationObserver === 'undefined') {
      writeServerField(field, this._name, this._initial);
      return;
    }

    if (isEditedField(field)) {
      queueMicrotask(() => {
        this._read();
        this._follow();
      });
    } else {
      this._follow();
    }

    this.onConnect();
    if (field.localName === 'select') {
      this._options = new MutationObserver(() => this._write());
      this._options.observe(field, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['value'] });
    }
  }

  /**
   * Gives the signal what the user wrote: before the listeners of the template, which find it in the signal, and after
   * them, since one may have corrected the field.
   */
  @HostListener('input', { capture: true })
  @HostListener('input')
  @HostListener('change')
  private _read(): void {
    const value = readField(this._field, this._name, this._held);
    if (value !== this._held) {
      this._held = value;
      this._model.set(value);
    }
  }

  /**
   * Gives the field the value of the signal, each time it changes.
   */
  private _follow(): void {
    this.effect(() => this._write());
  }

  /**
   * Gives the field the value of the signal now.
   */
  private _write(): void {
    const value = this._model();
    writeField(this._field, this._name, value);
    this._held = readField(this._field, this._name, value);
  }

  /**
   * Stops listening to the resets, as the component holding the field is removed.
   */
  public onDisconnect(): void {
    this._root?.removeEventListener('reset', this._onReset, true);
  }

  /**
   * Listens to the resets on the root holding the field now, as its component is inserted again.
   */
  public onConnect(): void {
    this._root = this._field.getRootNode();
    this._root.addEventListener('reset', this._onReset, true);
  }

  /**
   * Stops listening to the resets and following the options.
   */
  public onDestroy(): void {
    this.onDisconnect();
    this._options?.disconnect();
  }
}
