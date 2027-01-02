// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FakeElementInternals } from '../../types/fake-element-internals/fake-element-internals.type';
import { installFakeElementInternals } from './fake-element-internals.util';

/**
 * A form-associated element, recording the form callbacks the browser calls.
 */
class Field extends HTMLElement {
  public static readonly formAssociated = true;
  public readonly resets = vi.fn();
  public readonly disabledStates = new Array<boolean>();

  public formResetCallback(): void {
    this.resets();
  }

  public formDisabledCallback(disabled: boolean): void {
    this.disabledStates.push(disabled);
  }
}
customElements.define('x-fake-field', Field);

/**
 * A form-associated element declaring no form callback.
 */
class Silent extends HTMLElement {
  public static readonly formAssociated = true;
}
customElements.define('x-fake-silent', Silent);

/**
 * A custom element that is not form-associated, as a button setting its role.
 */
class Plain extends HTMLElement { }
customElements.define('x-fake-plain', Plain);

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

let installed: Disposable | undefined;

/**
 * Installs the fake for the test, disposed of after it.
 */
function install(): Disposable {
  installed = installFakeElementInternals();
  return installed;
}

/**
 * Creates a form-associated element in the given parent, with its internals.
 */
function field(parent: ParentNode = document.body, tag = 'x-fake-field'): { host: Field; internals: FakeElementInternals } {
  const host = document.createElement(tag) as Field;
  parent.append(host);
  return { host, internals: host.attachInternals() as FakeElementInternals };
}

afterEach(() => {
  installed?.[Symbol.dispose]();
  installed = undefined;
  document.body.replaceChildren();
});

describe('installFakeElementInternals()', () => {
  it('installs attachInternals and the methods of the forms, putting back what was there once disposed of', () => {
    const { reset, checkValidity } = HTMLFormElement.prototype;
    const elements = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements');
    const { attachShadow } = Element.prototype;
    expect('attachInternals' in HTMLElement.prototype).toBe(false);

    const disposable = install();
    expect('attachInternals' in HTMLElement.prototype).toBe(true);
    expect(HTMLFormElement.prototype.reset).not.toBe(reset);
    expect(Element.prototype.attachShadow).not.toBe(attachShadow);

    disposable[Symbol.dispose]();
    expect('attachInternals' in HTMLElement.prototype).toBe(false);
    expect(HTMLFormElement.prototype.reset).toBe(reset);
    expect(HTMLFormElement.prototype.checkValidity).toBe(checkValidity);
    expect(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements')).toEqual(elements);
    expect(Element.prototype.attachShadow).toBe(attachShadow);
    // Disposed of twice, it changes nothing
    disposable[Symbol.dispose]();
    expect(HTMLFormElement.prototype.reset).toBe(reset);
  });

  it('installs nothing where the DOM has ElementInternals, nor while another installation is in place', () => {
    const outer = install();
    const attachInternals = HTMLElement.prototype.attachInternals;

    const inner = installFakeElementInternals();
    inner[Symbol.dispose]();

    expect(HTMLElement.prototype.attachInternals).toBe(attachInternals);
    outer[Symbol.dispose]();
    expect('attachInternals' in HTMLElement.prototype).toBe(false);
  });

  it('refuses an element that is not a custom element, or holds its internals already, as the browser does', () => {
    install();
    const { host } = field();

    expect(() => document.createElement('div').attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('non-custom elements') }));
    expect(() => host.attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('already attached') }));
  });

  it('refuses an element whose name no class defines, one not upgraded yet, and a customized built-in element', () => {
    install();
    const notUpgraded = document.createElement('x-fake-late');
    class Late extends HTMLElement { }
    class Extended extends HTMLButtonElement { }
    customElements.define('x-fake-extended', Extended, { extends: 'button' });

    for (const element of [document.createElement('x-never-defined'), notUpgraded, document.createElement('button', { is: 'x-fake-extended' })]) {
      expect(() => element.attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('non-custom elements') }));
    }

    customElements.define('x-fake-late', Late);
    expect(document.createElement('x-fake-late').attachInternals()).toBeDefined();
  });

  it('looks the class of an element up in its own registry, where scoped registries exist', () => {
    install();
    class Scoped extends HTMLElement { }
    customElements.define('x-fake-scoped', Scoped);
    const scoped = document.createElement('x-fake-scoped');
    const registry = { get: vi.fn(() => undefined) };
    Object.defineProperty(scoped, 'customElementRegistry', { value: registry });

    expect(() => scoped.attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError' }));
    expect(registry.get).toHaveBeenCalledWith('x-fake-scoped');

    registry.get.mockReturnValue(Scoped as never);
    expect(scoped.attachInternals()).toBeDefined();
  });

  it('keeps the value and the state given to the form, the state being the value when none is given', () => {
    install();
    const { internals } = field();
    expect([internals.formValue, internals.formState]).toEqual([null, null]);

    internals.setFormValue('3');
    expect([internals.formValue, internals.formState]).toEqual(['3', '3']);

    internals.setFormValue('3', 'three stars');
    expect([internals.formValue, internals.formState]).toEqual(['3', 'three stars']);
  });

  it('sets the validity, deriving valid from its flags', () => {
    install();
    const { internals } = field();
    expect(internals.validity.valid).toBe(true);

    internals.setValidity({ valueMissing: true, customError: true }, 'Choose a rating.');
    expect(internals.validity).toMatchObject({ valid: false, valueMissing: true, customError: true, tooShort: false });
    expect(internals.validationMessage).toBe('Choose a rating.');

    internals.setValidity({ valueMissing: false }, 'kept out');
    expect([internals.validity.valid, internals.validationMessage]).toEqual([true, '']);

    internals.setValidity({ tooLong: true }, 'Too long.');
    internals.setValidity();
    expect([internals.validity.valid, internals.validationMessage]).toEqual([true, '']);
  });

  it('throws as the browser does for an error without a message', () => {
    install();
    const { internals } = field();

    expect(() => internals.setValidity({ valueMissing: true })).toThrow(new TypeError('Failed to execute \'setValidity\' on \'ElementInternals\': The second argument should not be empty if one or more flags in the first argument are true.'));
    expect(() => internals.setValidity({ valueMissing: true }, '')).toThrow(TypeError);
    expect(internals.validity.valid).toBe(true);
  });

  it('takes an anchor of the shadow root of the element, also in a nested one, and refuses any other', () => {
    install();
    const { host, internals } = field();
    const root = host.attachShadow({ mode: 'open' });
    const star = root.appendChild(document.createElement('button'));
    const nested = root.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));

    internals.setValidity({ customError: true }, 'Choose a rating.', star);
    internals.setValidity({ customError: true }, 'Choose a rating.', nested);
    for (const anchor of [host, document.body.appendChild(document.createElement('button')), document.createElement('input')]) {
      expect(() => internals.setValidity({ customError: true }, 'Choose a rating.', anchor)).toThrow(expect.objectContaining({ name: 'NotFoundError' }));
    }
  });

  it('dispatches a cancelable invalid when its validity is checked or reported and it is invalid', () => {
    install();
    const { host, internals } = field();
    const invalid = vi.fn((event: Event) => expect([event.cancelable, event.bubbles]).toEqual([true, false]));
    host.addEventListener('invalid', invalid);

    expect([internals.checkValidity(), internals.reportValidity()]).toEqual([true, true]);
    expect(invalid).not.toHaveBeenCalled();

    internals.setValidity({ valueMissing: true }, 'Required.');
    expect([internals.checkValidity(), internals.reportValidity()]).toEqual([false, false]);
    expect(invalid).toHaveBeenCalledTimes(2);
  });

  it('bars from the validation an element disabled by its attribute or a fieldset, or readonly', () => {
    install();
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    const { host, internals } = field(fieldset);
    internals.setValidity({ valueMissing: true }, 'Required.');
    expect([internals.willValidate, internals.validationMessage]).toEqual([true, 'Required.']);

    for (const [element, name] of [[host, 'disabled'], [host, 'readonly'], [fieldset, 'disabled']] as const) {
      element.setAttribute(name, '');
      expect([internals.willValidate, internals.validationMessage, internals.checkValidity(), internals.validity.valid]).toEqual([false, '', true, false]);
      element.removeAttribute(name);
    }
  });

  it('is not disabled in the first legend of a disabled fieldset, unless an outer one disables it', () => {
    install();
    const outer = document.body.appendChild(document.createElement('fieldset'));
    const inner = outer.appendChild(document.createElement('fieldset'));
    inner.setAttribute('disabled', '');
    const legend = inner.appendChild(document.createElement('legend'));
    const { internals } = field(legend);
    expect(internals.willValidate).toBe(true);

    outer.setAttribute('disabled', '');
    expect(internals.willValidate).toBe(false);
  });

  it('finds the form holding the element, or the one its form attribute names in its tree', () => {
    install();
    const holding = document.body.appendChild(document.createElement('form'));
    const { host, internals } = field(holding);
    expect(internals.form).toBe(holding);

    const named = document.body.appendChild(document.createElement('form'));
    named.id = 'other';
    host.setAttribute('form', 'other');
    expect(internals.form).toBe(named);

    host.setAttribute('form', 'missing');
    expect(internals.form).toBeNull();
    document.body.appendChild(document.createElement('div')).id = 'not-a-form';
    host.setAttribute('form', 'not-a-form');
    expect(internals.form).toBeNull();

    const shadowRoot = document.body.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'open' });
    const inShadow = shadowRoot.appendChild(document.createElement('form'));
    inShadow.id = 'other';
    const { host: shadowHost, internals: shadowInternals } = field(shadowRoot);
    shadowHost.setAttribute('form', 'other');
    expect(shadowInternals.form).toBe(inShadow);
  });

  it('finds no form for an element in none, nor for one out of the document naming a form', () => {
    install();
    const { internals } = field();
    expect(internals.form).toBeNull();

    const detached = document.createElement('x-fake-field');
    const detachedInternals = detached.attachInternals();
    detached.setAttribute('form', 'other');
    expect(detachedInternals.form).toBeNull();
  });

  it('finds the labels naming the element and the one holding it', () => {
    install();
    const holding = document.body.appendChild(document.createElement('label'));
    const { host, internals } = field(holding);
    expect(Array.from(internals.labels)).toEqual([holding]);

    host.id = 'rating';
    const naming = document.body.appendChild(document.createElement('label'));
    naming.htmlFor = 'rating';
    const other = document.body.appendChild(document.createElement('label'));
    other.htmlFor = 'comment';
    expect(Array.from(internals.labels)).toEqual([naming, holding]);

    holding.htmlFor = 'rating';
    expect(Array.from(internals.labels)).toEqual([holding, naming]);
    holding.htmlFor = 'comment';
    expect(Array.from(internals.labels)).toEqual([naming]);
  });

  it('holds the custom states, the role, the ARIA properties and the shadow root of any custom element', () => {
    install();
    const host = document.body.appendChild(document.createElement('x-fake-plain'));
    const internals = host.attachInternals();
    expect(internals.shadowRoot).toBeNull();
    const root = host.attachShadow({ mode: 'open' });

    internals.states.add('touched');
    internals.role = 'button';
    internals.ariaDisabled = 'true';

    expect([internals.shadowRoot, [...internals.states], internals.role, internals.ariaDisabled]).toEqual([root, ['touched'], 'button', 'true']);
  });

  it('refuses the form members on an element that is not form-associated, as the browser does', () => {
    install();
    const internals = document.body.appendChild(document.createElement('x-fake-plain')).attachInternals();
    const members: Array<() => unknown> = [
      () => internals.form, () => internals.labels, () => internals.willValidate, () => internals.validity, () => internals.validationMessage,
      () => internals.setFormValue('x'), () => internals.setValidity({}), () => internals.checkValidity(), () => internals.reportValidity()
    ];

    for (const member of members) {
      expect(member).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('not a form-associated custom element') }));
    }
  });

  it('resets the form-associated elements of a form after its native fields, unless its reset event is cancelled', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    const input = form.appendChild(document.createElement('input'));
    const { host } = field(form);
    const { host: outside } = field();
    field(form, 'x-fake-silent');
    form.appendChild(document.createElement('x-fake-plain')).attachInternals();
    input.value = 'typed';

    form.reset();
    expect([input.value, host.resets.mock.calls.length, outside.resets.mock.calls.length]).toEqual(['', 1, 0]);

    form.addEventListener('reset', event => event.preventDefault());
    form.reset();
    expect(host.resets).toHaveBeenCalledOnce();
  });

  it('reads the cancellation of the reset event even when a listener above the form stops its propagation', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    const { host } = field(form);
    const stop = (event: Event): void => event.stopPropagation();
    const stopAndCancel = (event: Event): void => {
      event.stopPropagation();
      event.preventDefault();
    };

    document.addEventListener('reset', stop, true);
    try {
      form.reset();
      expect(host.resets).toHaveBeenCalledOnce();
    } finally {
      document.removeEventListener('reset', stop, true);
    }

    document.addEventListener('reset', stopAndCancel, true);
    try {
      form.reset();
      expect(host.resets).toHaveBeenCalledOnce();
    } finally {
      document.removeEventListener('reset', stopAndCancel, true);
    }
  });

  it('leaves the dispatchEvent of the form as it was, the events its listeners dispatch meanwhile going through it', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    const { host } = field(form);
    const changed = vi.fn();
    form.addEventListener('reset', () => form.dispatchEvent(new Event('change', { cancelable: true })));
    form.addEventListener('change', changed);
    form.addEventListener('change', event => event.preventDefault());

    // The first reset reads it through the proxy happy-dom gives of the form, which binds it to the form
    form.reset();
    form.reset();
    expect([changed.mock.calls.length, host.resets.mock.calls.length]).toEqual([2, 2]);

    const spy = vi.spyOn(form, 'dispatchEvent');
    form.reset();
    expect(form.dispatchEvent).toBe(spy);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ type: 'reset' }));
    expect([changed.mock.calls.length, host.resets.mock.calls.length]).toEqual([3, 3]);

    // An own dispatchEvent deleted is not put back
    spy.mockRestore();
    Reflect.deleteProperty(form, 'dispatchEvent');
    form.reset();
    expect([Object.hasOwn(form, 'dispatchEvent'), host.resets.mock.calls.length]).toEqual([false, 4]);
  });

  it('resets and checks the elements of a form whose methods are called on the proxy happy-dom gives of it', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    const { host, internals } = field(form);
    const { host: outside } = field();
    const custom = vi.fn();
    form.addEventListener('custom', custom);
    internals.setValidity({ valueMissing: true }, 'Required.');

    HTMLFormElement.prototype.reset.call(form);
    // The dispatchEvent its proxy bound to the form while the fake read it stays callable
    form.dispatchEvent(new Event('custom'));
    expect([host.resets.mock.calls.length, outside.resets.mock.calls.length, custom.mock.calls.length]).toEqual([1, 0, 1]);
    expect(HTMLFormElement.prototype.checkValidity.call(form)).toBe(false);
  });

  it('checks the validity of the form-associated elements of a form, blocking its submission', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    const { host, internals } = field(form);
    field();
    form.appendChild(document.createElement('x-fake-plain')).attachInternals();
    const submit = vi.fn((event: Event) => event.preventDefault());
    const invalid = vi.fn();
    form.addEventListener('submit', submit);
    host.addEventListener('invalid', invalid);
    expect(form.checkValidity()).toBe(true);

    internals.setValidity({ valueMissing: true }, 'Required.');
    expect([form.checkValidity(), form.reportValidity()]).toEqual([false, false]);
    form.requestSubmit();
    expect([submit.mock.calls.length, invalid.mock.calls.length]).toEqual([0, 3]);

    internals.setValidity({});
    form.requestSubmit();
    expect(submit).toHaveBeenCalledOnce();
  });

  it('calls formDisabledCallback when a fieldset or the disabled attribute disables or enables the element', async () => {
    install();
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    fieldset.setAttribute('disabled', '');
    const { host } = field(fieldset);
    field(fieldset, 'x-fake-silent');
    document.body.appendChild(document.createElement('x-fake-plain')).attachInternals();
    await flush();
    expect(host.disabledStates).toEqual([true]);

    fieldset.removeAttribute('disabled');
    await flush();
    host.setAttribute('disabled', '');
    await flush();
    host.removeAttribute('disabled');
    await flush();
    document.body.append(host);
    fieldset.setAttribute('disabled', '');
    fieldset.append(host);
    await flush();

    expect(host.disabledStates).toEqual([true, false, true, false, true]);
  });

  it('follows the shadow root holding an element, and an element attached out of the document once inserted', async () => {
    install();
    const shadowRoot = document.body.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'open' });
    const fieldset = shadowRoot.appendChild(document.createElement('fieldset'));
    const { host } = field(fieldset);
    const detached = document.createElement('x-fake-field') as Field;
    detached.attachInternals();
    await flush();

    fieldset.setAttribute('disabled', '');
    document.body.append(detached);
    await flush();
    detached.setAttribute('disabled', '');
    await flush();

    expect([host.disabledStates, detached.disabledStates]).toEqual([[true], [true]]);
  });

  it('follows an open shadow root already in the document at the installation, nested in another', async () => {
    const outer = document.body.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'open' });
    const existing = outer.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'open' });
    const fieldset = existing.appendChild(document.createElement('fieldset'));
    fieldset.setAttribute('disabled', '');
    install();
    const field = document.createElement('x-fake-field') as Field;
    field.attachInternals();
    await flush();

    // Inserted after the check into a root holding no other host
    fieldset.append(field);
    await flush();
    fieldset.removeAttribute('disabled');
    await flush();

    expect(field.disabledStates).toEqual([true, false]);
  });

  it('follows a shadow root attached after the installation, a closed one too', async () => {
    install();
    const later = document.body.appendChild(document.createElement('x-fake-plain')).attachShadow({ mode: 'closed' });
    const fieldset = later.appendChild(document.createElement('fieldset'));
    fieldset.setAttribute('disabled', '');
    const field = document.createElement('x-fake-field') as Field;
    field.attachInternals();
    await flush();

    // Inserted after the check into a root holding no other host
    fieldset.append(field);
    await flush();
    fieldset.removeAttribute('disabled');
    await flush();
    field.setAttribute('disabled', '');
    await flush();

    expect(field.disabledStates).toEqual([true, false, true]);
  });

  it('follows an element attached out of any tree, inserted into the document after the check', async () => {
    install();
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    fieldset.setAttribute('disabled', '');
    const container = document.createElement('div');
    const detached = document.createElement('x-fake-field') as Field;
    const contained = document.createElement('x-fake-field') as Field;
    detached.attachInternals();
    contained.attachInternals();
    await flush();
    expect([detached.disabledStates, contained.disabledStates]).toEqual([[], []]);

    fieldset.append(detached);
    container.append(contained);
    await flush();
    document.body.append(container);
    contained.setAttribute('disabled', '');
    await flush();
    fieldset.removeAttribute('disabled');
    await flush();

    expect([detached.disabledStates, contained.disabledStates]).toEqual([[true, false], [true]]);
  });

  it('gives the elements of a form with the form-associated ones it owns, in the order of the document', () => {
    install();
    const form = document.body.appendChild(document.createElement('form'));
    form.innerHTML = '<input name="first"><input name="last">';
    const [first, last] = form.querySelectorAll('input');
    expect(Array.from(form.elements)).toEqual([first, last]);

    const { host } = field(form);
    host.setAttribute('name', 'field');
    last.before(host);
    const { host: outside } = field();
    const { elements } = form;
    expect(Array.from(elements)).toEqual([first, host, last]);
    expect([elements.length, elements[1], elements.item(1), elements.item(3)]).toEqual([3, host, host, null]);
    expect([elements.namedItem('field'), elements.namedItem('last'), elements.namedItem('none')]).toEqual([host, last, null]);
    const named = elements as unknown as Record<string, Element | undefined>;
    expect([named['field'], named['first'], named['none']]).toEqual([host, first, undefined]);

    outside.id = 'outside';
    form.append(outside);
    expect(form.elements.namedItem('outside')).toBe(outside);
  });

  it('checks the disabled states once however many elements attach, and no longer once disposed of', async () => {
    const disposable = install();
    const fieldset = document.body.appendChild(document.createElement('fieldset'));
    const { host: first } = field(fieldset);
    await flush();
    // The observer of the body checks first, the check queued by the second element then has nothing to do
    fieldset.setAttribute('disabled', '');
    const { host: second } = field(fieldset);
    await flush();
    expect([first.disabledStates, second.disabledStates]).toEqual([[true], [true]]);

    const { host: third } = field(fieldset);
    disposable[Symbol.dispose]();
    await flush();
    expect(third.disabledStates).toEqual([]);
  });
});
