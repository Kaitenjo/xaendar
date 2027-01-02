import type { NativeFormField } from '../../types/native-form-field.type';
import { readRadioValue } from '../form-field/form-field.utils';

/**
 * The models of `FieldValueDirective`.
 */
export const FIELD_MODELS = ['value', 'valueAsNumber', 'checked', 'values'] as const;

/**
 * The name of a model of `FieldValueDirective`.
 */
export type FieldModel = typeof FIELD_MODELS[number];

/**
 * What a model not bound holds: none of their types has it, so that a signal which may hold `undefined` is refused.
 */
export const UNBOUND = undefined as never;

/**
 * The types of `<input>` whose `valueAsNumber` is a number.
 */
const NUMBER_TYPES = ['number', 'range', 'date', 'time', 'datetime-local', 'month', 'week'];

/**
 * The attributes of an `<input>` its first value comes from, `value` last: the browser corrects it by the others, as a
 * number out of a range, a color it does not know, or none where the type always has one.
 */
const VALUE_ATTRIBUTES = ['type', 'multiple', 'min', 'max', 'step', 'value'];

/**
 * Ensures the directive has one model, the one of its element, which the type-check does not know.
 *
 * @param field - The element.
 * @param bound - The models bound.
 * @throws When the element has no value to follow, or the model is not its own.
 */
export function assertFieldModel(field: NativeFormField, bound: readonly FieldModel[]): void {
  const isInput = field.localName === 'input';
  const tag = `<${field.localName}${isInput ? ` type="${typeOf(field)}"` : field.hasAttribute('multiple') ? ' multiple' : ''}>`;
  const fitting = modelsOf(field);
  if (!fitting.length) {
    throw new Error(`@@fieldValue cannot follow the value of ${tag}: ${isInput ? 'the browser lets only the user choose files, read them in a (change) listener' : 'it follows an <input>, a <select> or a <textarea>; a component has its own [(value)]'}`);
  }

  if (bound.length !== 1 || !fitting.includes(bound[0])) {
    throw new Error(`@@fieldValue on ${tag} takes ${fitting.map(name => `[(${name})]`).join(' or ')}, not ${bound.length ? bound.map(name => `[(${name})]`).join(' and ') : 'a signal holding undefined, or none'}`);
  }
}

/**
 * Gives the models a field takes.
 *
 * @param field - The element.
 * @returns The models fitting it, none for an element with no value to follow.
 */
function modelsOf(field: NativeFormField): readonly FieldModel[] {
  switch (field.localName) {
    case 'textarea':
      return ['value'];
    case 'select':
      return [field.hasAttribute('multiple') ? 'values' : 'value'];
    case 'input':
      const type = typeOf(field);
      return type === 'file' ? [] : type === 'checkbox' ? ['checked'] : NUMBER_TYPES.includes(type) ? ['valueAsNumber', 'value'] : ['value'];
    default:
      return [];
  }
}

/**
 * Gives the type of an `<input>` from its attribute, the element of the server having no such property.
 *
 * @param field - The field.
 * @returns The type, in lower case.
 */
function typeOf(field: NativeFormField): string {
  return field.getAttribute('type')?.toLowerCase() || 'text';
}

/**
 * Reads what a field holds, as a model gives it.
 *
 * @param field - The field.
 * @param name - The model.
 * @param current - The last value of the model, given back when the field holds the same options, or when no radio of
 * its group is chosen.
 * @returns The value.
 */
export function readField(field: NativeFormField, name: FieldModel, current: unknown): unknown {
  const input = field as HTMLInputElement;
  switch (name) {
    case 'checked':
      return input.checked;
    case 'valueAsNumber':
      return Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber;
    case 'values':
      // Not `selectedOptions`, which happy-dom gives once and then leaves as it was
      const values = Array.from((field as HTMLSelectElement).options).filter(option => option.selected).map(option => option.value);
      return Array.isArray(current) && values.length === current.length && values.every(value => current.includes(value)) ? current : values;
    default:
      return input.type === 'radio' ? readRadioValue(input) ?? current : field.value;
  }
}

/**
 * Writes the value of a model into a field, only when it holds another one: writing the same text moves the caret, and
 * empties a number half typed, which reads as none.
 *
 * @param field - The field.
 * @param name - The model.
 * @param value - The value.
 */
export function writeField(field: NativeFormField, name: FieldModel, value: unknown): void {
  const input = field as HTMLInputElement;
  if (input.type === 'radio') {
    input.checked = input.value === value;
  } else if (readField(field, name, value) === value) {
    return;
  } else if (name === 'values') {
    const select = field as HTMLSelectElement;
    // Tells `FormFieldDirective`, which follows this property and not the one of the options
    select.selectedIndex = -1;
    for (const option of select.options) {
      option.selected = (value as readonly string[]).includes(option.value);
    }
  } else {
    // An empty text for what is no number, which the browsers refuse; in a <select> it chooses the option with an empty
    // value, if any
    const isEmpty = name === 'valueAsNumber' ? !Number.isFinite(value) : value === null;
    Reflect.set(field, isEmpty ? 'value' : name, isEmpty ? '' : value);
  }
}

/**
 * Tells whether the user changed a field the server wrote, or the browser restored it: it no longer holds what its
 * attributes say.
 *
 * @param field - The field.
 * @returns `true` when it was changed.
 */
export function isEditedField(field: NativeFormField): boolean {
  if (field.localName === 'select') {
    const select = field as HTMLSelectElement;
    const options = Array.from(select.options);
    return select.multiple || options.some(option => option.hasAttribute('selected'))
      ? options.some(option => option.selected !== option.hasAttribute('selected'))
      : select.selectedIndex > 0;
  }

  const input = field as HTMLInputElement;
  return input.type === 'checkbox' || input.type === 'radio'
    ? input.checked !== input.defaultChecked
    : input.value !== input.defaultValue && (field.localName === 'textarea' || input.value !== readFirstValue(input));
}

/**
 * Gives the value an `<input>` started from, as the browser corrected the one of its attribute.
 *
 * @param input - The input.
 * @returns The value of a new one with the same attributes.
 */
function readFirstValue(input: HTMLInputElement): string {
  const first = document.createElement('input');
  for (const name of VALUE_ATTRIBUTES) {
    const value = input.getAttribute(name);
    if (value !== null) {
      first.setAttribute(name, value);
    }
  }

  return first.value;
}

/**
 * Writes the first value of a model in the HTML of the server, as the attributes or the text a field starts from. The
 * options of a `<select>` are written after it: it has nothing of its own telling the one chosen.
 *
 * @param field - The element of the server.
 * @param name - The model.
 * @param value - The value.
 */
export function writeServerField(field: NativeFormField, name: FieldModel, value: unknown): void {
  if (field.localName === 'textarea') {
    field.textContent = value as string;
  } else if (field.localName === 'input') {
    const type = typeOf(field);
    if (name === 'checked' || type === 'radio') {
      field.toggleAttribute('checked', name === 'checked' ? value as boolean : field.getAttribute('value') === value);
    } else if (value !== null && (name === 'value' || type === 'number' || type === 'range')) {
      field.setAttribute('value', `${value}`);
    }
  }
}
