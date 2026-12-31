// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { effect } = await import('@xaendar/reactivity');
const { NativeFieldTarget } = await import('./native-field-target.model');

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/**
 * Follows a native field.
 *
 * @param field - The field.
 * @param validate - Called when another radio of its group is chosen.
 * @returns Its target.
 */
function targetOf(field: ConstructorParameters<typeof NativeFieldTarget>[0], validate: () => void = () => undefined): InstanceType<typeof NativeFieldTarget> {
  return new NativeFieldTarget(field, validate);
}

/**
 * Follows the value of a target in an effect, as the validation does.
 *
 * @returns What gives the last value read, once the observers and the effects ran.
 */
function follow(target: InstanceType<typeof NativeFieldTarget>): () => Promise<unknown> {
  let last: unknown;
  effect(() => {
    last = target.value();
  });
  return async () => {
    await flush();
    await flush();
    return last;
  };
}

describe('NativeFieldTarget', () => {
  it('takes the form of the field and its value, read again when the user edits it and after the reset', async () => {
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.type = 'number';
    input.value = '3';
    form.appendChild(input);
    const target = targetOf(input);
    const values = new Array<unknown>();
    effect(() => values.push(target.value()));

    expect(target.form).toBe(form);
    expect(values).toEqual([3]);

    input.value = '4';
    target.edited();
    await flush();
    input.value = '';
    target.reset();
    await flush();

    expect(values).toEqual([3, 4, null]);
    expect(targetOf(document.createElement('textarea')).form).toBeNull();
  });

  it('gives the form owning the field now: the one it was moved into, or the one its form attribute names, inserted after it', () => {
    const first = document.body.appendChild(document.createElement('form'));
    const input = first.appendChild(document.createElement('input'));
    const target = targetOf(input);
    const second = document.body.appendChild(document.createElement('form'));

    second.appendChild(input);
    expect(target.form).toBe(second);

    input.setAttribute('form', 'native-target-owner');
    document.body.appendChild(input);
    expect(target.form).toBeNull();
    first.id = 'native-target-owner';
    expect(target.form).toBe(first);
    document.body.replaceChildren();
  });

  it('reads the value again once the template rendered the content of a <select> or a <textarea>, which follows the start of the directive', async () => {
    const select = document.createElement('select');
    const textarea = document.createElement('textarea');
    const selectTarget = targetOf(select);
    const selectValue = follow(selectTarget);
    const textareaTarget = targetOf(textarea);
    const textareaValue = follow(textareaTarget);

    const option = document.createElement('option');
    option.value = 'a';
    option.setAttribute('selected', '');
    select.appendChild(option);
    textarea.appendChild(document.createTextNode('hello'));

    expect(await selectValue()).toBe('a');
    expect(await textareaValue()).toBe('hello');
  });

  it('reads the value again when the options of a <select> or the text of a <textarea> come later or change, until destroyed', async () => {
    const select = document.createElement('select');
    const textarea = document.createElement('textarea');
    const selectTarget = targetOf(select);
    const selectValue = follow(selectTarget);
    const textareaTarget = targetOf(textarea);
    const textareaValue = follow(textareaTarget);
    expect([await selectValue(), await textareaValue()]).toEqual(['', '']);

    select.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    const text = textarea.appendChild(document.createTextNode('loaded'));
    expect([await selectValue(), await textareaValue()]).toEqual(['a', 'loaded']);

    select.options[1].setAttribute('selected', '');
    text.data = 'loaded again';
    expect([await selectValue(), await textareaValue()]).toEqual(['b', 'loaded again']);

    selectTarget.destroy();
    textareaTarget.destroy();
    select.replaceChildren();
    text.data = 'later';
    expect([await selectValue(), await textareaValue()]).toEqual(['b', 'loaded again']);
  });

  it('reads the field again when code writes its value, in any form, or its checked state as a property, until destroyed', async () => {
    const input = document.createElement('input');
    const target = targetOf(input);
    const value = follow(target);
    input.value = 'Ada';
    expect([input.value, await value()]).toEqual(['Ada', 'Ada']);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    const checkboxTarget = targetOf(checkbox);
    const checkboxValue = follow(checkboxTarget);
    checkbox.checked = true;
    expect([checkbox.checked, await checkboxValue()]).toEqual([true, true]);

    const number = document.createElement('input');
    number.type = 'number';
    const numberTarget = targetOf(number);
    const numberValue = follow(numberTarget);
    number.valueAsNumber = 5;
    // happy-dom writes it through `value`, a browser does not
    expect([number.valueAsNumber, await numberValue(), Object.hasOwn(number, 'valueAsNumber')]).toEqual([5, 5, true]);

    const select = document.createElement('select');
    select.innerHTML = '<option>a</option><option>b</option>';
    const selectTarget = targetOf(select);
    const selectValue = follow(selectTarget);
    select.selectedIndex = 1;
    expect([select.selectedIndex, await selectValue()]).toEqual([1, 'b']);

    target.destroy();
    input.value = 'Grace';
    expect([input.value, await value(), Object.hasOwn(input, 'value')]).toEqual(['Grace', 'Ada', false]);

    target.resume();
    expect(await value()).toBe('Grace');
    input.value = 'Edith';
    expect(await value()).toBe('Edith');
  });

  it('is not followed by the effect writing the value of the field', async () => {
    const input = document.createElement('input');
    const target = targetOf(input);
    const run = vi.fn(() => {
      input.value = 'Ada';
    });
    const stop = effect(run);

    target.edited();
    await flush();
    await flush();

    expect(run).toHaveBeenCalledOnce();
    stop();
  });

  it('gives the error of its constraints, and takes the first error of the validators as its custom error', () => {
    const input = document.createElement('input');
    input.required = true;
    const target = targetOf(input);
    const setCustomValidity = vi.spyOn(input, 'setCustomValidity');

    expect(target.ownErrors()).toEqual([{ name: 'valueMissing', message: input.validationMessage }]);

    target.setCustomErrors([{ name: 'noSundays', message: 'Sunday' }, { name: 'tooLong', message: 'Long' }]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('Sunday');
    target.setCustomErrors([]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('');
    target.setCustomErrors([{ name: 'odd', message: '' }]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('This value is not valid.');
  });

  it('reads its value and its validity again when an attribute changing them changes without an event, until destroyed', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const target = targetOf(input);
    const runs = new Array<string>();
    effect(() => runs.push(`${String(target.value())} ${target.ownErrors().map(error => error.name).join()}`));
    await flush();

    input.required = true;
    await flush();
    input.setAttribute('value', 'Ann');
    await flush();
    input.setAttribute('title', 'not observed');
    await flush();
    target.destroy();
    input.setAttribute('value', '');
    await flush();

    expect(runs).toEqual([' ', ' valueMissing', 'Ann ']);
    input.remove();
  });

  it('tells whether the browser validates it, following its disabled and readonly attributes and the fieldsets holding it', async () => {
    const outer = document.body.appendChild(document.createElement('fieldset'));
    const inner = outer.appendChild(document.createElement('fieldset'));
    const input = inner.appendChild(document.createElement('input'));
    // happy-dom leaves the fieldsets out of willValidate, which the browser reads
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'willValidate')!.get!;
    Object.defineProperty(input, 'willValidate', { get: () => native.call(input) && !outer.disabled && !inner.disabled });
    const target = targetOf(input);
    const runs = new Array<boolean>();
    effect(() => runs.push(target.willValidate()));
    await flush();

    input.disabled = true;
    await flush();
    input.disabled = false;
    await flush();
    input.readOnly = true;
    await flush();
    input.readOnly = false;
    await flush();
    outer.disabled = true;
    await flush();
    outer.disabled = false;
    await flush();
    inner.disabled = true;
    await flush();
    target.destroy();
    inner.disabled = false;
    await flush();

    expect(runs).toEqual([true, false, true, false, true, false, true, false]);
    document.body.replaceChildren();
  });

  it('follows the fieldset holding a form with a field named closest, which the browser gives in place of the method', async () => {
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    const form = fieldset.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    Object.defineProperty(form, 'closest', { configurable: true, value: form.appendChild(document.createElement('input')) });
    // happy-dom leaves the fieldsets out of willValidate, which the browser reads
    Object.defineProperty(input, 'willValidate', { get: () => !fieldset.disabled });
    const target = targetOf(input);
    expect(target.willValidate()).toBe(true);

    fieldset.disabled = true;
    await flush();
    expect(target.willValidate()).toBe(false);
    fieldset.remove();
  });

  it('follows the fieldsets holding it out of a document too', () => {
    const fieldset = document.createElement('fieldset');
    const input = fieldset.appendChild(document.createElement('input'));

    expect(targetOf(input).willValidate()).toBe(true);
  });

  it('reads its validity again when the user edits it with its value unchanged', async () => {
    const input = document.createElement('input');
    const target = targetOf(input);
    await flush();
    const runs = vi.fn(() => target.ownErrors());
    effect(runs);

    target.edited();
    await flush();

    expect(runs).toHaveBeenCalledTimes(2);
  });

  it('reads a radio again when another radio of its group changes, of its form and its name only, until destroyed', async () => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    root.innerHTML = '<form><input type="radio" name="size" value="s" required><input type="radio" name="size" value="m"><input type="radio" name="other"><input type="checkbox" name="size"></form><input type="radio" name="size">';
    const [small, medium, other, checkbox, outside] = root.querySelectorAll('input');
    const validate = vi.fn();
    const target = targetOf(small, validate);
    await flush();
    const runs = vi.fn(() => target.ownErrors());
    effect(runs);
    const dispatch = (input: HTMLInputElement, type = 'change') => input.dispatchEvent(new Event(type, { bubbles: true }));

    medium.checked = true;
    dispatch(small);
    dispatch(other);
    dispatch(checkbox);
    dispatch(outside);
    await flush();
    expect(runs).toHaveBeenCalledOnce();
    expect(validate).not.toHaveBeenCalled();
    dispatch(medium, 'input');
    expect(validate).toHaveBeenCalledOnce();
    dispatch(medium);
    expect(validate).toHaveBeenCalledTimes(2);
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    expect(target.ownErrors()).toEqual([]);

    target.destroy();
    dispatch(medium, 'input');
    dispatch(medium);
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledTimes(2);
    document.body.replaceChildren();
  });

  it('has the value of its group, changed by the user or by code on another radio, rendered after it or removed', async () => {
    const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    root.innerHTML = '<form><input type="radio" name="size" value="s"></form>';
    const form = root.querySelector('form')!;
    const small = form.querySelector('input')!;
    const target = targetOf(small);
    const values = new Array<unknown>();
    const stop = effect(() => values.push(target.value()));
    const add = (value: string, checked: boolean) => {
      const radio = document.createElement('input');
      Object.assign(radio, { type: 'radio', name: 'size', value });
      radio.toggleAttribute('checked', checked);
      return form.appendChild(radio);
    };
    // Rendered with the first one, without the directive
    const medium = add('m', true);
    await flush();
    await flush();
    expect(values.at(-1)).toBe('m');
    expect(target.changed()).toBe(false);

    medium.checked = false;
    const large = add('l', true);
    const largeTarget = targetOf(large);
    await flush();
    await flush();
    expect(values.at(-1)).toBe('l');
    medium.checked = true;
    const color = add('red', false);
    color.name = 'color';
    const colorTarget = targetOf(color);
    large.checked = true;
    await flush();
    expect(values.at(-1)).toBe('l');
    largeTarget.destroy();
    large.remove();
    await flush();
    await flush();
    expect(values.at(-1)).toBeNull();

    medium.checked = true;
    medium.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect([values.at(-1), target.changed()]).toEqual(['m', true]);
    target.reset();
    expect(target.changed()).toBe(false);

    stop();
    target.destroy();
    colorTarget.destroy();
    document.body.replaceChildren();
  });

  it('stops following the radios of its group and its attributes while suspended, following them again where it is once resumed', async () => {
    const first = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    first.innerHTML = '<input type="radio" name="size" value="s" required><input type="radio" name="size" value="m">';
    const second = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    second.innerHTML = '<input type="radio" name="size" value="m">';
    const [small, medium] = first.querySelectorAll('input');
    const [moved] = second.querySelectorAll('input');
    const target = targetOf(small);
    await flush();
    const runs = vi.fn(() => target.ownErrors());
    effect(runs);
    const change = (input: HTMLInputElement) => input.dispatchEvent(new Event('change', { bubbles: true }));

    target.suspend();
    medium.checked = true;
    change(medium);
    small.setAttribute('disabled', '');
    await flush();
    expect(runs).toHaveBeenCalledOnce();

    second.appendChild(small);
    small.removeAttribute('disabled');
    target.resume();
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    change(medium);
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    change(moved);
    await flush();
    expect(runs).toHaveBeenCalledTimes(3);

    target.destroy();
    document.body.replaceChildren();
  });

  it('has no custom states to write', () => {
    const input = document.createElement('input');

    expect(() => targetOf(input).writeState('touched', true)).not.toThrow();
  });
});
