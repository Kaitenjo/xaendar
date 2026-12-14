// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { effect } = await import('@xaendar/core/signals');
const { NativeFieldTarget } = await import('./native-field-target.model');

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('NativeFieldTarget', () => {
  it('takes the form of the field and its value, read again when the user edits it and after the reset', async () => {
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.type = 'number';
    input.value = '3';
    form.appendChild(input);
    const target = new NativeFieldTarget(input);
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
    expect(new NativeFieldTarget(document.createElement('textarea')).form).toBeNull();
  });

  it('gives the form owning the field now: the one it was moved into, or the one its form attribute names, inserted after it', () => {
    const first = document.body.appendChild(document.createElement('form'));
    const input = first.appendChild(document.createElement('input'));
    const target = new NativeFieldTarget(input);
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
    const selectTarget = new NativeFieldTarget(select);
    const textareaTarget = new NativeFieldTarget(textarea);

    const option = document.createElement('option');
    option.value = 'a';
    option.setAttribute('selected', '');
    select.appendChild(option);
    textarea.appendChild(document.createTextNode('hello'));
    await flush();

    expect(selectTarget.value()).toBe('a');
    expect(textareaTarget.value()).toBe('hello');
  });

  it('gives the error of its constraints, and takes the first error of the validators as its custom error', () => {
    const input = document.createElement('input');
    input.required = true;
    const target = new NativeFieldTarget(input);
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
    const target = new NativeFieldTarget(input);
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

    expect(runs).toEqual([' ', ' ', ' valueMissing', 'Ann ']);
    input.remove();
  });

  it('tells whether the browser validates it, following its disabled and readonly attributes and the fieldsets holding it', async () => {
    const outer = document.body.appendChild(document.createElement('fieldset'));
    const inner = outer.appendChild(document.createElement('fieldset'));
    const input = inner.appendChild(document.createElement('input'));
    // happy-dom leaves the fieldsets out of willValidate, which the browser reads
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'willValidate')!.get!;
    Object.defineProperty(input, 'willValidate', { get: () => native.call(input) && !outer.disabled && !inner.disabled });
    const target = new NativeFieldTarget(input);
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

    expect(runs).toEqual([true, true, false, true, false, true, false, true, false]);
    document.body.replaceChildren();
  });

  it('follows the fieldsets holding it out of a document too', () => {
    const fieldset = document.createElement('fieldset');
    const input = fieldset.appendChild(document.createElement('input'));

    expect(new NativeFieldTarget(input).willValidate()).toBe(true);
  });

  it('reads its validity again when the user edits it with its value unchanged', async () => {
    const input = document.createElement('input');
    const target = new NativeFieldTarget(input);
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
    const target = new NativeFieldTarget(small);
    await flush();
    const runs = vi.fn(() => target.ownErrors());
    effect(runs);
    const change = (input: HTMLInputElement) => input.dispatchEvent(new Event('change', { bubbles: true }));

    medium.checked = true;
    change(small);
    change(other);
    change(checkbox);
    change(outside);
    await flush();
    expect(runs).toHaveBeenCalledOnce();
    change(medium);
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    expect(target.ownErrors()).toEqual([]);

    target.destroy();
    change(medium);
    await flush();
    expect(runs).toHaveBeenCalledTimes(2);
    document.body.replaceChildren();
  });

  it('stops following the radios of its group and its attributes while suspended, following them again where it is once resumed', async () => {
    const first = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    first.innerHTML = '<input type="radio" name="size" value="s" required><input type="radio" name="size" value="m">';
    const second = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    second.innerHTML = '<input type="radio" name="size" value="m">';
    const [small, medium] = first.querySelectorAll('input');
    const [moved] = second.querySelectorAll('input');
    const target = new NativeFieldTarget(small);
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

    expect(() => new NativeFieldTarget(input).writeState('touched', true)).not.toThrow();
  });
});
