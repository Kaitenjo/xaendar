// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  // Dev mode warns of an invalid transition of a computed signal, which a signal written then read by an effect causes
  loadSignals({ devMode: true });
});

const core = await import('@xaendar/core');
const { effect, signal } = await import('@xaendar/reactivity');
const { CustomElement, WebComponent, _defineRender, _enableHostDirectives, _scope } = core;
const { FormAssociatedDirective } = await import('./form-associated.directive');

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

let counter = 0;

/**
 * A field: a value, an anchor, and the bridge.
 */
class Field extends CustomElement {
  public readonly value = signal('a');
  public readonly count = signal(1);
  public readonly anchor = signal<HTMLElement | undefined>(undefined);

  public get control(): InstanceType<typeof FormAssociatedDirective> {
    return this.hostDirectives.get(FormAssociatedDirective)!;
  }
}

/**
 * Defines a component declaring the bridge among its host directives, whose `onInit` runs the given code, with an
 * `ElementInternals` recording the calls, which happy-dom lacks (none when `internals` is `null`).
 */
function createField(onInit: (field: Field) => void, internals: ElementInternals | null = fakeInternals()): { element: Field, internals: ElementInternals } {
  if (internals) {
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', { configurable: true, value: () => internals });
  }

  const selector = `x-associated-${counter++}`;

  @WebComponent({ selector, hostDirectives: [FormAssociatedDirective], templateUrl: './x.html' })
  class Component extends Field {
    public onInit(): void {
      onInit(this);
    }
  }
  _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));

  return { element: document.createElement(selector) as Field, internals: internals! };
}

/**
 * An `ElementInternals` recording the calls.
 */
function fakeInternals(): ElementInternals {
  return { setFormValue: vi.fn(), setValidity: vi.fn(), states: new Set<string>() } as unknown as ElementInternals;
}

describe('FormAssociatedDirective', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'attachInternals');
    document.body.replaceChildren();
  });

  it('makes its component form-associated, gives the form its value, and writes back the first one on reset', async () => {
    const { element, internals } = createField(field => field.control.setValue(field.value));
    document.body.appendChild(element);

    expect((element.constructor as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    expect(element.control.internals).toBe(internals);
    expect(element.control.source).toBe(element.value);
    expect(internals.setFormValue).toHaveBeenLastCalledWith('a');

    element.value.set('b');
    await flush();
    expect(internals.setFormValue).toHaveBeenLastCalledWith('b');

    (element as unknown as { formResetCallback(): void }).formResetCallback();
    expect(element.value()).toBe('a');
    (element as unknown as { formStateRestoreCallback(state: string, mode: string): void }).formStateRestoreCallback('c', 'restore');
    expect(element.value()).toBe('c');
  });

  it('gives the form the value of one signal only, again once connected again', () => {
    const { element } = createField(field => field.control.setValue(field.value));
    document.body.appendChild(element);

    expect(() => element.control.setValue(element.value)).toThrow('FormAssociatedDirective.setValue() was already called: a field gives its form the value of one signal, set once');
    element.remove();
    expect(() => document.body.appendChild(element)).not.toThrow();
  });

  it('takes its signal again once connected again after a first render that threw', () => {
    const { element, internals } = createField(field => field.control.setValue(field.value));
    const render = { throws: true };
    _defineRender(element.constructor as never, () => {
      if (render.throws) {
        render.throws = false;
        throw new Error('Not ready');
      }

      return _scope(null, { size: 5, nodes: 5 } as never);
    });
    try {
      document.body.appendChild(element);
    } catch {
      // happy-dom throws the error of a connection to the code inserting the element
    }
    element.remove();

    expect(() => document.body.appendChild(element)).not.toThrow();
    expect(element.control.source).toBe(element.value);
    expect(internals.setFormValue).toHaveBeenLastCalledWith('a');
  });

  it('writes back on reset the first value of its signal after a removal, the component giving the same signal again', () => {
    const { element } = createField(field => field.control.setValue(field.value));
    document.body.appendChild(element);
    element.value.set('typed');
    element.remove();
    document.body.appendChild(element);

    (element as unknown as { formResetCallback(): void }).formResetCallback();
    expect(element.value()).toBe('a');
  });

  it('writes back on reset the initial value given after the start, also once connected again, leaving the current value as it is', () => {
    const { element } = createField(field => field.control.setValue(field.value));
    const { formResetCallback } = element as unknown as { formResetCallback(): void };
    document.body.appendChild(element);

    element.value.set('typed');
    element.control.setInitialValue('loaded');
    expect(element.value()).toBe('typed');
    formResetCallback.call(element);
    expect(element.value()).toBe('loaded');

    element.remove();
    document.body.appendChild(element);
    element.value.set('typed');
    formResetCallback.call(element);
    expect(element.value()).toBe('loaded');
  });

  it('takes the first value of another signal given at a later connection', () => {
    const other = signal('other');
    let given = 0;
    const { element } = createField(field => field.control.setValue(given++ ? other : field.value));
    document.body.appendChild(element);
    // Destroyed by the framework, it connects again from its `onInit`: removed with the DOM APIs, it would resume instead
    core._removeNode(document.body, element);
    document.body.appendChild(element);
    other.set('typed');

    (element as unknown as { formResetCallback(): void }).formResetCallback();
    expect(other()).toBe('other');
  });

  it('follows the signal given once the component gives it later, as hydrated after the code reading its value', async () => {
    const { element, internals } = createField(() => undefined);
    document.body.appendChild(element);
    const { computed } = await import('@xaendar/reactivity');
    const value = computed(() => element.control.source?.());
    expect(value()).toBeUndefined();
    expect(internals.setFormValue).not.toHaveBeenCalled();

    element.control.setValue(element.value);
    await flush();

    expect(value()).toBe('a');
    expect(internals.setFormValue).toHaveBeenLastCalledWith('a');
  });

  it('converts the value for the form, leaving the restoration to the component, and follows the disabled state', () => {
    const { element, internals } = createField(field => field.control.setValue(field.count, count => String(count * 10)));
    document.body.appendChild(element);

    expect(internals.setFormValue).toHaveBeenLastCalledWith('10');
    (element as unknown as { formStateRestoreCallback(state: string, mode: string): void }).formStateRestoreCallback('30', 'autocomplete');
    expect(element.count()).toBe(1);

    expect(element.control.disabled()).toBe(false);
    (element as unknown as { formDisabledCallback(disabled: boolean): void }).formDisabledCallback(true);
    expect(element.control.disabled()).toBe(true);
  });

  it('gives the form the errors of its validators for its value, then the custom ones, replaced by each call', async () => {
    const { element, internals } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }], field.anchor);
    });
    document.body.appendChild(element);
    expect(element.control.errors()).toEqual([]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({});

    element.value.set('');
    await flush();
    expect(element.control.errors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, 'Required', undefined);

    const anchor = element.shadowRoot!.appendChild(document.createElement('button'));
    element.anchor.set(anchor);
    element.control.setCustomErrors([{ name: 'noSundays', message: 'Sunday' }]);
    await flush();
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true, customError: true }, 'Required', anchor);
    expect(element.control.errors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);

    element.control.setValidators([]);
    await flush();
    expect(element.control.errors()).toEqual([]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ customError: true }, 'Sunday', undefined);
  });

  it('gives the form the value and the validity before the listeners of the input and change the component dispatches', () => {
    const { element, internals } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }]);
    });
    const form = document.body.appendChild(document.createElement('form'));
    form.appendChild(element);
    const seen = new Array<unknown>();
    const listener = () => seen.push([vi.mocked(internals.setFormValue).mock.lastCall, vi.mocked(internals.setValidity).mock.lastCall, element.control.errors().length]);
    form.addEventListener('input', listener);
    form.addEventListener('change', listener);

    element.value.set('');
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.value.set('b');
    element.dispatchEvent(new Event('change', { bubbles: true }));

    expect(seen).toEqual([[[''], [{ valueMissing: true }, 'Required', undefined], 1], [['b'], [{}], 0]]);
  });

  it('is not followed by the effect dispatching the event', async () => {
    const { element } = createField(field => field.control.setValue(field.value));
    document.body.appendChild(element);
    const run = vi.fn(() => {
      element.dispatchEvent(new Event('change'));
    });
    const stop = effect(run);

    element.value.set('b');
    await flush();
    await flush();

    expect(run).toHaveBeenCalledOnce();
    stop();
  });

  it('has no errors while it is disabled, which the browser leaves out of the validation, and validates again once enabled', async () => {
    const { element, internals } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }]);
    });
    element.value.set('');
    document.body.appendChild(element);
    const callbacks = element as unknown as { formDisabledCallback(disabled: boolean): void };
    expect(element.control.errors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);

    callbacks.formDisabledCallback(true);
    await flush();
    expect(element.control.errors()).toEqual([]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({});

    callbacks.formDisabledCallback(false);
    await flush();
    expect(element.control.errors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, 'Required', undefined);
  });

  it('has no errors while its readonly attribute leaves it out of the validation of the browser, following it', async () => {
    const internals = { ...fakeInternals(), willValidate: false };
    const { element } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }]);
    }, internals as unknown as ElementInternals);
    element.value.set('');
    element.setAttribute('readonly', '');
    document.body.appendChild(element);
    expect([element.control.willValidate(), element.control.errors()]).toEqual([false, []]);

    internals.willValidate = true;
    element.removeAttribute('readonly');
    await flush();
    await flush();
    expect([element.control.willValidate(), element.control.errors()]).toEqual([true, [{ name: 'valueMissing', message: 'Required' }]]);

    element.remove();
    await flush();
    document.body.appendChild(element);
    internals.willValidate = false;
    element.setAttribute('readonly', '');
    await flush();
    await flush();
    expect(element.control.errors()).toEqual([]);
  });

  it('writes the value before the validity, in one run, with no warning and no second run for the custom errors', async () => {
    const calls = new Array<string>();
    const internals = {
      setFormValue: (value: unknown) => calls.push(`value ${String(value)}`),
      setValidity: (flags: object) => calls.push(`validity ${Object.keys(flags).join(',')}`),
      states: new Set<string>()
    } as unknown as ElementInternals;
    const validator = vi.fn((value: unknown) => value ? undefined : { valueMissing: 'Required' });
    const warn = vi.spyOn(console, 'warn');
    const { element } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([validator]);
    }, internals);
    document.body.appendChild(element);
    calls.length = 0;
    validator.mockClear();

    element.value.set('');
    await flush();
    element.value.set('b');
    await flush();
    element.value.set('');
    await flush();
    expect(calls).toEqual(['value ', 'validity valueMissing', 'value b', 'validity ', 'value ', 'validity valueMissing']);
    expect(validator).toHaveBeenCalledTimes(3);

    element.control.setCustomErrors([{ name: 'noSundays', message: 'Sunday' }]);
    element.control.setCustomErrors([{ name: 'noMondays', message: 'Monday' }]);
    await flush();
    expect(calls.slice(-2)).toEqual(['validity valueMissing,customError', 'validity valueMissing,customError']);
    expect(validator).toHaveBeenCalledTimes(3);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('gives the browser the first element taking the focus once found invalid without an anchor', async () => {
    const { element, internals } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }], field.anchor);
    });
    document.body.appendChild(element);
    const setValidity = vi.mocked(internals.setValidity);
    const find = () => {
      setValidity.mockClear();
      element.dispatchEvent(new Event('invalid'));
      return setValidity.mock.lastCall;
    };
    element.shadowRoot!.innerHTML = '<button>1</button>';
    const button = element.shadowRoot!.firstElementChild as HTMLElement;
    // Valid for the directive: a component writing its validity on the internals keeps it
    expect(find()).toBeUndefined();

    element.value.set('');
    await flush();
    expect(find()).toEqual([{ valueMissing: true }, 'Required', button]);
    element.value.set('b');
    element.control.setCustomErrors([{ name: 'noSundays', message: 'Sunday' }]);
    await flush();
    expect(find()).toEqual([{ customError: true }, 'Sunday', button]);

    // The host takes the focus itself
    element.tabIndex = 0;
    expect(find()).toBeUndefined();
    element.removeAttribute('tabindex');
    const delegates = vi.spyOn(element.shadowRoot!, 'delegatesFocus', 'get').mockReturnValue(true);
    expect(find()).toBeUndefined();
    delegates.mockRestore();
    const anchor = element.shadowRoot!.appendChild(document.createElement('input'));
    element.anchor.set(anchor);
    await flush();
    expect(find()).toBeUndefined();
    element.anchor.set(undefined);
    anchor.remove();
    await flush();
    button.remove();
    expect(find()).toBeUndefined();
  });

  it('gives the browser no anchor the component no longer holds, which it would throw for', async () => {
    const { element, internals } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Required' }], field.anchor);
    });
    document.body.appendChild(element);
    element.shadowRoot!.innerHTML = '<input><button>1</button>';
    const [input, button] = element.shadowRoot!.children;
    element.anchor.set(input as HTMLElement);

    // Removed by the template, the query still giving it
    input.remove();
    element.value.set('');
    await flush();
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, 'Required', undefined);

    element.dispatchEvent(new Event('invalid'));
    expect(internals.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, 'Required', button);
  });

  it('writes nothing where the DOM has no ElementInternals, as on the server', () => {
    const { element } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([() => ({ valueMissing: 'Required' })]);
    }, null);

    expect(() => document.body.appendChild(element)).not.toThrow();
    expect(element.control.internals).toBeNull();
    expect(element.control.errors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);
  });

  it('names the native field with the labels of the component, the ones rendered later too, and at each focus', async () => {
    const labels = new Array<HTMLLabelElement>();
    const { element } = createField(field => field.control.setValue(field.value), { ...fakeInternals(), labels } as unknown as ElementInternals);
    const input = document.createElement('input');
    element.shadowRoot!.append(input);
    document.body.append(element);
    labels.push(document.createElement('label'));
    await new Promise(resolve => setTimeout(resolve));
    expect(input.ariaLabelledByElements).toEqual(labels);

    labels.push(document.createElement('label'));
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(input.ariaLabelledByElements).toEqual(labels);
  });

  it('writes on the native field the name and the description given to its component, and follows them', async () => {
    @WebComponent({ selector: 'x-associated-named', hostDirectives: [{ directive: FormAssociatedDirective, properties: ['aria-label', 'aria-description'] }], templateUrl: './x.html' })
    class Named extends Field { }
    _defineRender(Named, () => _scope(null, { size: 5, nodes: 5 } as never));
    const element = document.createElement('x-associated-named') as Named & { 'aria-label': string, 'aria-description': string };
    const input = document.createElement('input');
    element.shadowRoot!.append(input);
    element['aria-label'] = 'Search';
    document.body.append(element);
    const texts = () => [input.getAttribute('aria-label'), input.getAttribute('aria-description')];
    expect(texts()).toEqual(['Search', null]);

    element['aria-description'] = 'Type a word.';
    await flush();
    expect(texts()).toEqual(['Search', 'Type a word.']);

    element['aria-label'] = '';
    element['aria-description'] = '';
    await flush();
    expect(texts()).toEqual([null, null]);
    expect(element.getAttributeNames()).toEqual([]);
  });

  it('marks the native field while the component has errors, its own or the custom ones', async () => {
    const { element } = createField(field => {
      field.control.setValue(field.value);
      field.control.setValidators([value => value ? undefined : { valueMissing: 'Empty.' }]);
    });
    const input = document.createElement('input');
    document.body.append(element);
    element.control.setCustomErrors([{ name: 'taken', message: 'Taken.' }]);

    // Rendered after the validity was written: marked with the focus
    element.shadowRoot!.append(input);
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(input.getAttribute('aria-invalid')).toBe('true');

    element.control.setCustomErrors([]);
    expect(input.hasAttribute('aria-invalid')).toBe(false);

    element.value.set('');
    await flush();
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  describe('on Enter', () => {
    /**
     * A component field holding the given HTML in its shadow root, in a form recording its submissions.
     */
    function createFormField(html: string): { element: Field, inner: HTMLElement, submitted: ReturnType<typeof vi.fn> } {
      const form = document.createElement('form');
      const submitted = vi.fn((event: Event) => event.preventDefault());
      form.addEventListener('submit', submitted);
      const { element } = createField(field => field.control.setValue(field.value), { ...fakeInternals(), form } as unknown as ElementInternals);
      element.shadowRoot!.innerHTML = html;
      form.append(element);
      document.body.append(form);
      return { element, inner: element.shadowRoot!.querySelector<HTMLElement>('input, textarea')!, submitted };
    }

    /**
     * Dispatches the `keypress` of a key on an element, then waits for the task the form is submitted in.
     */
    async function pressOn(target: Element, init: KeyboardEventInit = { key: 'Enter' }): Promise<void> {
      target.dispatchEvent(new KeyboardEvent('keypress', { bubbles: true, composed: true, cancelable: true, ...init }));
      await new Promise(resolve => setTimeout(resolve));
    }

    it('submits the form from a text input inside the component, once for each key pressed', async () => {
      const { inner, submitted } = createFormField('<input />');

      await pressOn(inner, { key: 'a' });
      await pressOn(inner, { key: 'Enter', repeat: true });
      expect(submitted).not.toHaveBeenCalled();

      await pressOn(inner);
      expect(submitted).toHaveBeenCalledOnce();
    });

    it('submits nothing when a listener prevents the event, even the last one', async () => {
      const { inner, submitted } = createFormField('<input />');
      document.body.addEventListener('keypress', event => event.preventDefault(), { once: true });

      await pressOn(inner);

      expect(submitted).not.toHaveBeenCalled();
    });

    it('leaves the other elements, and the fields with a form of their own, inside or given to the slots', async () => {
      for (const html of ['<textarea></textarea>', '<input type="checkbox" />', '<form><input /></form>']) {
        const { inner, submitted } = createFormField(html);
        await pressOn(inner);
        expect(submitted, html).not.toHaveBeenCalled();
      }

      const { element, submitted } = createFormField('<slot></slot>');
      // A component given to the slots submits the form itself
      const slotted = document.createElement('x-slotted');
      slotted.attachShadow({ mode: 'open' }).innerHTML = '<input />';
      element.append(slotted);
      await pressOn(slotted.shadowRoot!.querySelector('input')!);
      expect(submitted).not.toHaveBeenCalled();
    });

    it('does nothing for a component removed before the submission', async () => {
      const { element, inner, submitted } = createFormField('<input />');
      const internals = element.control.internals as { form: HTMLFormElement | null };
      inner.addEventListener('keypress', () => internals.form = null);

      await pressOn(inner);

      expect(submitted).not.toHaveBeenCalled();
    });
  });
});
