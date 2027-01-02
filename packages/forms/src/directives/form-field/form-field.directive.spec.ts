// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { signal } = await import('@xaendar/reactivity');
const { CustomElement, WebComponent, _defineRender, _enableHostDirectives, _resolveDirective, _scope, _setInput, CustomDirective } = core;
const { FormAssociatedDirective } = await import('../form-associated/form-associated.directive');
const { FormFieldDirective } = await import('./form-field.directive');
const { maxLength, required } = await import('../../utils/validators/validators.utils');

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

type Control = InstanceType<typeof FormFieldDirective>;

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/**
 * Lets the tasks queued run.
 */
const task = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Applies the directive to an element with the validators given, as a template does, and starts it. Its host listeners
 * are bound by the runtime, which the spec does not run: {@link dispatch} gives the events to the handlers.
 */
function apply(element: HTMLElement, validators: unknown[] = []): Control {
  const control = new FormFieldDirective();
  control[core._SET_DIRECTIVE_ELEMENT] = element;
  _setInput(undefined as never, control, { name: 'validators', value: validators } as never);
  control.onInit();
  return control;
}

/**
 * Dispatches an event on the field, or on an element inside it, giving it to the handler the directive declares for it as
 * its host listener does.
 */
function dispatch(control: Control, type: 'change' | 'focusout' | 'input', target: Element = control.element): void {
  const handlers = control as unknown as { _edit(event: Event): void, markAsTouched(): void };
  const listener = (event: Event) => type === 'focusout' ? handlers.markAsTouched() : handlers._edit(event);
  control.element.addEventListener(type, listener, true);
  target.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  control.element.removeEventListener(type, listener, true);
}

let counter = 0;

describe('FormFieldDirective', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'attachInternals');
    document.body.replaceChildren();
  });

  it('is the custom directive of the selector formField', () => {
    expect(_resolveDirective({ selector: 'formField' }, CustomDirective, undefined)).toBe(FormFieldDirective);
  });

  it('gives a native field the states, its own error and the ones of the validators, the first one as its custom error', async () => {
    const form = document.createElement('form');
    const input = document.createElement('input');
    input.required = true;
    form.appendChild(input);
    document.body.appendChild(form);
    const setCustomValidity = vi.spyOn(input, 'setCustomValidity');
    const control = apply(input, [maxLength(2, 'Too long.')]);

    expect([control.untouched(), control.pristine(), control.valid()]).toEqual([true, true, false]);
    expect(control.errors()).toEqual([{ name: 'valueMissing', message: input.validationMessage || expect.any(String) }]);

    input.value = 'abc';
    dispatch(control, 'input');
    dispatch(control, 'focusout');
    await flush();
    expect([control.untouched(), control.pristine(), control.valid()]).toEqual([false, false, false]);
    expect(control.errors()).toEqual([{ name: 'tooLong', message: 'Too long.' }]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('Too long.');

    input.value = 'ab';
    dispatch(control, 'change');
    await flush();
    expect([control.valid(), control.errors()]).toEqual([true, []]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('');

    form.dispatchEvent(new Event('reset'));
    await task();
    expect([control.untouched(), control.pristine()]).toEqual([true, true]);

    control.onDestroy();
    form.dispatchEvent(new Event('reset'));
    expect(setCustomValidity).toHaveBeenLastCalledWith('');
  });

  it('shows the errors the code gives after the others until the user changes the field or the form is reset, blocking the submission', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input, [maxLength(2, 'Too long.')]);
    control.setErrors([{ name: 'server', message: 'Taken.' }]);
    expect([control.valid(), control.errors(), input.validationMessage, control.untouched()]).toEqual([false, [{ name: 'server', message: 'Taken.' }], 'Taken.', true]);

    input.value = 'abc';
    await flush();
    expect(control.errors().map(error => error.name)).toEqual(['tooLong', 'server']);
    control.setErrors([]);
    expect(control.errors().map(error => error.name)).toEqual(['tooLong']);

    input.disabled = true;
    await flush();
    control.setErrors([{ name: 'server', message: 'Taken.' }]);
    expect(control.valid()).toBe(true);
    input.disabled = false;
    input.value = 'a';
    await flush();
    expect(control.errors().map(error => error.name)).toEqual(['server']);
    dispatch(control, 'input');
    expect([control.valid(), input.validationMessage]).toEqual([true, '']);

    control.setErrors([{ name: 'server', message: 'Taken.' }]);
    form.dispatchEvent(new Event('reset'));
    await task();
    expect(control.valid()).toBe(true);
  });

  it('removes the errors the code gave a radio when the user chooses another one of its group', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    form.innerHTML = '<input type="radio" name="plan" value="a"><input type="radio" name="plan" value="b">';
    const [first, second] = form.querySelectorAll('input');
    const control = apply(first);
    control.setErrors([{ name: 'server', message: 'Gone.' }]);
    second.checked = true;
    second.dispatchEvent(new Event('input', { bubbles: true }));
    expect(control.valid()).toBe(true);
    control.onDestroy();
  });

  it('is touched and pristine as the code says, the change of the user forgotten', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const control = apply(input);
    control.markAsTouched();
    dispatch(control, 'input');
    expect([control.untouched(), control.pristine()]).toEqual([false, false]);

    control.markAsPristine();
    input.required = true;
    await flush();
    expect([control.untouched(), control.pristine(), control.valid()]).toEqual([false, true, false]);
  });

  it('reads the field once the form reset it, also when the user resets it, the microtasks running before the reset of the fields', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input, [maxLength(2, 'Too long.')]);
    input.value = 'abc';
    dispatch(control, 'input');
    await flush();
    expect(control.valid()).toBe(false);

    // The order of a reset the user starts: the listeners, the microtasks, then the reset of the fields
    form.dispatchEvent(new Event('reset'));
    await flush();
    input.value = '';
    await task();

    expect([control.valid(), control.errors(), control.pristine()]).toEqual([true, [], true]);
    expect(input.validationMessage).toBe('');
  });

  it('stays as it is after a reset cancelled, or bubbling from an element of the form', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input);
    dispatch(control, 'input');
    form.addEventListener('reset', event => event.preventDefault(), { once: true });

    form.dispatchEvent(new Event('reset', { cancelable: true }));
    input.dispatchEvent(new Event('reset', { bubbles: true }));
    await task();

    expect(control.pristine()).toBe(false);
  });

  it('is reset by the form its form attribute names, inserted after it', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    input.setAttribute('form', 'search');
    const control = apply(input);
    const form = document.createElement('form');
    form.id = 'search';
    document.body.appendChild(form);
    dispatch(control, 'input');
    dispatch(control, 'focusout');

    form.dispatchEvent(new Event('reset'));
    await task();

    expect([control.untouched(), control.pristine()]).toEqual([true, true]);
  });

  it('follows the reset of the form it was moved into, no longer the one of the form it left', async () => {
    const first = document.body.appendChild(document.createElement('form'));
    const second = document.body.appendChild(document.createElement('form'));
    const input = first.appendChild(document.createElement('input'));
    const control = apply(input);
    second.appendChild(input);
    dispatch(control, 'input');

    first.dispatchEvent(new Event('reset'));
    await task();
    expect(control.pristine()).toBe(false);

    second.dispatchEvent(new Event('reset'));
    await task();
    expect(control.pristine()).toBe(true);
  });

  it('hears the reset of its form in the shadow root holding both, which the event does not leave', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const form = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input);
    dispatch(control, 'input');

    form.dispatchEvent(new Event('reset'));
    await task();

    expect(control.pristine()).toBe(true);
  });

  it('is reset by the form a component joined after the directive started', async () => {
    const internals = { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>(), form: null as HTMLFormElement | null };
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-joining-field-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('');

      public onInit(): void {
        this.hostDirectives.get(FormAssociatedDirective)!.setValue(this.value);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const control = apply(element);
    const form = document.body.appendChild(document.createElement('form'));
    internals.form = form;
    dispatch(control, 'input');

    form.dispatchEvent(new Event('reset'));
    await task();

    expect([control.pristine(), [...internals.states]]).toEqual([true, []]);
    control.onDestroy();
  });

  it('no longer hears the resets once destroyed', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input);
    dispatch(control, 'input');

    control.onDestroy();
    form.dispatchEvent(new Event('reset'));
    await task();

    expect(control.pristine()).toBe(false);
  });

  it('stops hearing the resets while the component holding it is out of the document, hearing the ones of the root holding it once inserted again', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const control = apply(input);
    dispatch(control, 'input');

    control.onDisconnect();
    form.dispatchEvent(new Event('reset'));
    await task();
    expect(control.pristine()).toBe(false);

    const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    const other = root.appendChild(document.createElement('form'));
    other.appendChild(input);
    control.onConnect();
    other.dispatchEvent(new Event('reset'));
    await task();
    expect(control.pristine()).toBe(true);
    control.onDestroy();
  });

  it('follows nothing to suspend nor resume once onInit threw, nor for a component following nothing outside', () => {
    const control = new FormFieldDirective();
    control[core._SET_DIRECTIVE_ELEMENT] = document.createElement('div');
    expect(() => control.onInit()).toThrow('which is neither a native field');

    expect(() => control.onDisconnect()).not.toThrow();
    expect(() => control.onConnect()).not.toThrow();
  });

  it('gives a disabled native field no errors, as the browser leaves it out of the validation, until enabled', async () => {
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    const input = fieldset.appendChild(document.createElement('input'));
    input.required = true;
    // happy-dom leaves the fieldsets out of willValidate, which the browser reads
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'willValidate')!.get!;
    Object.defineProperty(input, 'willValidate', { get: () => native.call(input) && !fieldset.disabled });
    const validator = vi.fn(() => ({ must: 'Must.' }));
    const control = apply(input, [validator]);
    expect(control.errors().map(error => error.name)).toEqual(['valueMissing', 'must']);

    input.disabled = true;
    await flush();
    expect([control.valid(), control.errors()]).toEqual([true, []]);
    expect(input.validationMessage).toBe('');

    input.disabled = false;
    fieldset.disabled = true;
    await flush();
    expect([control.valid(), control.errors()]).toEqual([true, []]);
    validator.mockClear();
    _setInput(undefined as never, control, { name: 'validators', value: [validator] } as never);
    await flush();
    expect(validator).not.toHaveBeenCalled();

    fieldset.disabled = false;
    await flush();
    expect(control.valid()).toBe(false);
    expect(control.errors().map(error => error.name)).toEqual(['valueMissing', 'must']);
    expect(input.validationMessage).toBe('Must.');
    control.onDestroy();
  });

  it('follows the validators it is given, and stays dirty when the value goes back', async () => {
    const input = document.createElement('input');
    const control = apply(input, [required('Required.')]);
    expect(control.errors()).toEqual([{ name: 'valueMissing', message: 'Required.' }]);

    input.value = 'a';
    dispatch(control, 'input');
    input.value = '';
    dispatch(control, 'input');
    await flush();
    expect([control.pristine(), control.valid()]).toEqual([false, false]);

    _setInput(undefined as never, control, { name: 'validators', value: [] } as never);
    await flush();
    expect(control.valid()).toBe(true);
  });

  it('gives a component the states and the validators, joined with its own errors through its bridge', async () => {
    const internals = { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>(), form: null } as unknown as ElementInternals;
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-control-field-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal(0);
      public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;

      public onInit(): void {
        this.control.setValue(this.value, value => String(value));
        this.control.setValidators([value => value ? undefined : { valueMissing: 'Choose.' }]);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.createElement(selector) as Component;
    document.body.appendChild(element);
    const control = apply(element, [(value: unknown) => value === 1 ? { noOne: 'Not one.' } : undefined]);

    expect(control.errors()).toEqual([{ name: 'valueMissing', message: 'Choose.' }]);

    element.value.set(1);
    dispatch(control, 'change');
    dispatch(control, 'focusout');
    await flush();
    expect(control.errors()).toEqual([{ name: 'noOne', message: 'Not one.' }]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ customError: true }, 'Not one.', undefined);
    expect([...internals.states].sort()).toEqual(['dirty', 'touched']);

    (element as unknown as { formDisabledCallback(disabled: boolean): void }).formDisabledCallback(true);
    await flush();
    expect([control.valid(), control.errors()]).toEqual([true, []]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({});
    (element as unknown as { formDisabledCallback(disabled: boolean): void }).formDisabledCallback(false);
    await flush();
    expect(control.errors()).toEqual([{ name: 'noOne', message: 'Not one.' }]);
    // A component follows its value itself: nothing to suspend nor resume outside of it
    expect(() => {
      control.onDisconnect();
      control.onConnect();
    }).not.toThrow();

    control.onDestroy();
    await flush();
    expect(internals.setValidity).toHaveBeenLastCalledWith({});
  });

  it('has the errors and the validity of the new value at once when the user edits a native field or a component', () => {
    const input = document.body.appendChild(document.createElement('input'));
    const control = apply(input, [maxLength(2, 'Too long.')]);
    const setCustomValidity = vi.spyOn(input, 'setCustomValidity');
    input.value = 'abc';
    dispatch(control, 'input');
    expect([control.valid(), control.errors()]).toEqual([false, [{ name: 'tooLong', message: 'Too long.' }]]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('Too long.');
    input.value = 'ab';
    dispatch(control, 'input');
    expect([control.valid(), control.errors()]).toEqual([true, []]);
    expect(setCustomValidity).toHaveBeenLastCalledWith('');

    const internals = { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>(), form: null } as unknown as ElementInternals;
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-edited-field-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('a');

      public onInit(): void {
        const form = this.hostDirectives.get(FormAssociatedDirective)!;
        form.setValue(this.value);
        form.setValidators([required('Choose.')]);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const component = apply(element, [maxLength(2, 'Too long.')]);
    element.value.set('');
    dispatch(component, 'change');
    expect(component.errors()).toEqual([{ name: 'valueMissing', message: 'Choose.' }]);
    expect(internals.setFormValue).toHaveBeenLastCalledWith('');
    element.value.set('abc');
    dispatch(component, 'change');
    expect(component.errors()).toEqual([{ name: 'tooLong', message: 'Too long.' }]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ tooLong: true }, 'Too long.', undefined);
  });

  it('runs the validators once for each event of the user, on a native field and on a component', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const validator = vi.fn(() => undefined);
    const control = apply(input, [validator]);
    await flush();
    validator.mockClear();
    input.value = 'a';
    dispatch(control, 'input');
    expect(validator.mock.calls).toEqual([['a', true]]);
    await flush();
    dispatch(control, 'change');
    await flush();
    expect(validator.mock.calls).toEqual([['a', true], ['a', true]]);

    const own = vi.fn(() => undefined);
    const selector = `x-validated-once-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('');

      public onInit(): void {
        const form = this.hostDirectives.get(FormAssociatedDirective)!;
        form.setValue(this.value);
        form.setValidators([own]);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const component = apply(element, [validator]);
    await flush();
    validator.mockClear();
    own.mockClear();
    element.value.set('b');
    dispatch(component, 'input');
    await flush();
    expect([own.mock.calls, validator.mock.calls]).toEqual([[['b', true]], [['b', true]]]);
  });

  it('validates again at each event and update() of a component what no signal tells, as a list changed in place', async () => {
    let limit = 1;
    const own = vi.fn((value: unknown) => (value as string[]).length < limit ? { tooFew: 'Too few.' } : undefined);
    const outer = vi.fn((value: unknown) => (value as string[]).length < limit ? { few: 'Few.' } : undefined);
    const selector = `x-changed-in-place-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal<string[]>([]);
      public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;

      public onInit(): void {
        this.control.setValue(this.value, value => value.join());
        this.control.setValidators([own]);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const component = apply(element, [outer]);
    await flush();
    expect(component.errors().map(({ name }) => name)).toEqual(['tooFew', 'few']);

    own.mockClear();
    outer.mockClear();
    element.value().push('a');
    dispatch(component, 'input');
    expect([component.valid(), element.control.errors()]).toEqual([true, []]);
    await flush();
    expect([own.mock.calls.length, outer.mock.calls.length]).toEqual([1, 1]);

    limit = 2;
    element.control.update();
    expect(element.control.errors()).toEqual([{ name: 'tooFew', message: 'Too few.' }]);
    await flush();
    expect(component.errors().map(({ name }) => name)).toEqual(['tooFew', 'few']);
    expect([own.mock.calls.length, outer.mock.calls.length]).toEqual([2, 2]);
  });

  it('validates again at the input of an element inside a component, which a validator may read and no signal tells', async () => {
    const selector = `x-element-read-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('');
      public readonly control = this.hostDirectives.get(FormAssociatedDirective)!;
      public badInput = false;

      public onInit(): void {
        this.control.setValue(this.value);
        this.control.setValidators([() => this.badInput ? { number: 'Not a number.' } : undefined]);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const component = apply(element, []);
    await flush();
    expect(component.valid()).toBe(true);

    element.badInput = true;
    element.shadowRoot!.appendChild(document.createElement('input')).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await flush();
    expect(component.errors()).toEqual([{ name: 'number', message: 'Not a number.' }]);
  });

  it('validates every radio of a group before the listeners of the form, also when the code chooses one', async () => {
    const form = document.body.appendChild(document.createElement('form'));
    form.innerHTML = '<input type="radio" name="size" value="s"><input type="radio" name="size" value="m">';
    const [small, medium] = form.querySelectorAll('input');
    const controls = [small, medium].map(radio => apply(radio, [required('Choose.')]));
    await flush();
    expect(controls.map(control => control.valid())).toEqual([false, false]);
    const heard = new Array<unknown>();
    form.addEventListener('input', () => heard.push([form.checkValidity(), controls[0].valid(), controls[0].pristine()]));

    medium.checked = true;
    dispatch(controls[1], 'input');

    expect(heard).toEqual([[true, true, false]]);
    controls.forEach(control => control.onDestroy());
  });

  it('makes a component dirty for an event inside it only once its value changes, at once for an event of its own', async () => {
    const internals = { states: new Set<string>(), setFormValue: vi.fn(), setValidity: vi.fn() };
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-search-field-${counter++}`;
    const value = signal('it');

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Search extends CustomElement {
      public onInit(): void {
        this.hostDirectives.get(FormAssociatedDirective)!.setValue(value);
      }
    }
    _defineRender(Search, () => _scope(null, { size: 5, nodes: 5 } as never));

    const form = document.body.appendChild(document.createElement('form'));
    Object.assign(internals, { form });
    const element = form.appendChild(document.createElement(selector));
    const search = element.shadowRoot!.appendChild(document.createElement('input'));
    const control = apply(element);
    value.set('fr');
    await flush();
    await task();
    dispatch(control, 'input', search);
    await flush();
    expect([control.pristine(), [...internals.states]]).toEqual([true, []]);

    value.set('en');
    await flush();
    expect([control.pristine(), [...internals.states]]).toEqual([false, ['dirty']]);

    dispatch(control, 'input', search);
    form.dispatchEvent(new Event('reset'));
    await task();
    value.set('de');
    await flush();
    await task();
    expect(control.pristine()).toBe(true);

    // The listener of a click writes the value, whose effect runs before the input of the checkbox
    value.set('es');
    await flush();
    dispatch(control, 'input', search);
    expect(control.pristine()).toBe(false);
    form.dispatchEvent(new Event('reset'));
    await task();
    expect(control.pristine()).toBe(true);

    dispatch(control, 'change');
    expect(control.pristine()).toBe(false);
    control.onDestroy();
  });

  it('removes the custom states of a component when it is destroyed, so that a directive applied again starts untouched and pristine', () => {
    const internals = { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>(), form: null } as unknown as ElementInternals;
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-reapplied-field-${counter++}`;

    @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('');

      public onInit(): void {
        this.hostDirectives.get(FormAssociatedDirective)!.setValue(this.value);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const control = apply(element);
    dispatch(control, 'input');
    dispatch(control, 'focusout');
    expect([...internals.states].sort()).toEqual(['dirty', 'touched']);

    control.onDestroy();
    expect([...internals.states]).toEqual([]);

    const again = apply(element);
    expect([again.untouched(), again.pristine(), [...internals.states]]).toEqual([true, true, []]);
    again.onDestroy();
  });

  it('takes a component whose host directive extends the bridge', () => {
    const internals = { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>(), form: null } as unknown as ElementInternals;
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
    const selector = `x-extended-field-${counter++}`;
    class ExtendedAssociated extends FormAssociatedDirective { }

    @WebComponent({ selector, hostDirectives: [ExtendedAssociated], templateUrl: './x.html' })
    class Component extends CustomElement {
      public readonly value = signal('');

      public onInit(): void {
        this.hostDirectives.get(ExtendedAssociated)!.setValue(this.value);
      }
    }
    _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.body.appendChild(document.createElement(selector) as Component);
    const control = apply(element, [required('Required.')]);

    expect(control.errors()).toEqual([{ name: 'valueMissing', message: 'Required.' }]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, 'Required.', undefined);
    control.onDestroy();
  });

  it('refuses an element that is neither a native field nor a component with the bridge, whatever methods it has', () => {
    class Impostor extends HTMLElement {
      public setCustomValidity(): void { }
    }
    customElements.define(`x-impostor-${counter++}`, Impostor);

    expect(() => apply(document.createElement('div'))).toThrow('FormFieldDirective is applied to <div>, which is neither a native field (<input>, <select>, <textarea>) nor a component declaring FormAssociatedDirective among its host directives');
    expect(() => apply(new Impostor())).toThrow('which is neither a native field');
  });

  it('follows nothing on the server, whose DOM has no MutationObserver, refusing an element that is no field all the same', () => {
    vi.stubGlobal('MutationObserver', undefined);
    try {
      const field = document.createElement('input');
      const control = apply(field, [required()]);
      expect(control.valid()).toBe(true);
      expect(control.errors()).toEqual([]);
      expect(() => control.onDestroy()).not.toThrow();
      expect(() => apply(document.createElement('div'))).toThrow('which is neither a native field');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is destroyed without error once onInit threw, as the runtime destroys it all the same', () => {
    const control = new FormFieldDirective();
    control[core._SET_DIRECTIVE_ELEMENT] = document.createElement('div');
    expect(() => control.onInit()).toThrow('which is neither a native field');

    expect(() => control.onDestroy()).not.toThrow();
  });
});
