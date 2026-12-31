import { isDisabledByFieldset } from '@xaendar/internals/dom';

/**
 * Selects the options of a `<select>` as the user does: the options of the values given become selected, the others
 * not, then an `input` (bubbling and composed) and a `change` (bubbling) are dispatched, when the selection changed,
 * which setting `value` in code does not do. A `<select>` without `multiple` takes one value. The helper is
 * synchronous: call `await whenStable()` before reading what the listeners changed.
 *
 * @example
 * ```ts
 * selectOption(fixture.query('select')!, 'it');
 * await whenStable();
 * expect(fixture.element.lang()).toBe('it');
 * ```
 *
 * @param select - The `<select>`.
 * @param values - The values of the options to select.
 * @throws If the `<select>` is disabled (by its own `disabled` or a disabled `<fieldset>`), if a `<select>` without
 *   `multiple` is given other than one value, or if a value names no option, or a disabled one, which the user cannot
 *   select.
 */
export function selectOption(select: HTMLSelectElement, ...values: string[]): void {
  if (select.disabled || isDisabledByFieldset(select)) {
    throw new Error('selectOption: the <select> is disabled, so the user cannot change it');
  }

  if (!select.multiple && values.length !== 1) {
    throw new Error(`selectOption: a <select> without multiple selects one value, ${values.length} given`);
  }

  const options = Array.from(select.options);
  for (const value of values) {
    const option = options.find(candidate => candidate.value === value);
    if (!option || option.disabled) {
      throw new Error(`selectOption: the <select> has no ${option ? 'enabled ' : ''}option of value "${value}" the user can select`);
    }
  }

  const before = options.map(option => option.selected);
  for (const option of options) {
    if (select.multiple || values.includes(option.value)) {
      option.selected = values.includes(option.value);
    }
  }

  if (options.some((option, i) => option.selected !== before[i])) {
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/**
 * Checks or unchecks a checkbox, or checks a radio, as the user does by clicking it, only when its state differs: the
 * click toggles it and dispatches `input` and `change`, and a listener of the click preventing it gives it its state
 * back, as in the browser. The helper is synchronous: call `await whenStable()` before reading what the listeners
 * changed.
 *
 * @example
 * ```ts
 * setChecked(fixture.query('input[type=checkbox]')!);
 * await whenStable();
 * expect(fixture.element.accepted()).toBe(true);
 * ```
 *
 * @param input - The checkbox or the radio.
 * @param checked - Whether it ends checked: `true` by default.
 * @throws If the input is neither a checkbox nor a radio, if it is disabled (by its own `disabled` or a disabled
 *   `<fieldset>`), or when asked to uncheck a radio, which the user does by checking another radio of its group.
 */
export function setChecked(input: HTMLInputElement, checked = true): void {
  if (input.type !== 'checkbox' && input.type !== 'radio') {
    throw new Error(`setChecked: the <input> is of type "${input.type}", not a checkbox nor a radio`);
  }

  if (input.disabled || isDisabledByFieldset(input)) {
    throw new Error(`setChecked: the ${input.type} is disabled, so the user cannot change it`);
  }

  if (!checked && input.type === 'radio') {
    throw new Error('setChecked: the user cannot uncheck a radio: check another radio of its group');
  }

  if (input.checked !== checked) {
    input.click();
  }
}
