// @vitest-environment happy-dom
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { ValidityFlag } from '../../types/validity-flag.type';
import { findFocusable, findFormErrors, holdsElement, isNativeFormField, isSameRadioGroup, joinFormErrors, NO_FORM_ERRORS, NO_FORM_VALIDATORS, readNativeErrors, readNativeValue, validityMessage, writeFormValidity, writeState } from './form-field.utils';
import { maxLength, required } from '../validators/validators.utils';

/**
 * An `ElementInternals` recording the calls, which happy-dom lacks.
 */
function fakeInternals(): ElementInternals {
  return { setValidity: vi.fn(), states: new Set<string>() } as unknown as ElementInternals;
}

/**
 * Creates an `<input>` of a type, with a value.
 */
function input(type: string, value = ''): HTMLInputElement {
  const element = document.createElement('input');
  element.type = type;
  element.value = value;
  return element;
}

describe('form control', () => {
  it('finds every error of every validator for the value, in order, the native names and the ones of its own', () => {
    expect(findFormErrors([() => undefined, value => ({ valueMissing: `Required ${String(value)}`, rangeOverflow: undefined }), () => ({ noSundays: 'Not on Sundays', tooLong: 'Too long' })], 'x')).toEqual([
      { name: 'valueMissing', message: 'Required x' },
      { name: 'noSundays', message: 'Not on Sundays' },
      { name: 'tooLong', message: 'Too long' }
    ]);
  });

  it('finds the same shared list when the validators pass, or there are none', () => {
    expect(findFormErrors([() => undefined, () => ({}), () => ({ valueMissing: undefined })], 'x')).toBe(NO_FORM_ERRORS);
    expect(findFormErrors(NO_FORM_VALIDATORS, 'x')).toBe(NO_FORM_ERRORS);
    expect([NO_FORM_ERRORS, NO_FORM_VALIDATORS]).toEqual([[], []]);
  });

  it('joins two lists of errors, keeping one as it is when the other is empty', () => {
    const first = [{ name: 'a', message: 'A' }];
    const second = [{ name: 'b', message: 'B' }];

    expect(joinFormErrors(first, second)).toEqual([...first, ...second]);
    expect(joinFormErrors(NO_FORM_ERRORS, second)).toBe(second);
    expect(joinFormErrors(first, NO_FORM_ERRORS)).toBe(first);
  });

  it('names every flag of ValidityState', () => {
    expectTypeOf<ValidityFlag>().toEqualTypeOf<keyof ValidityStateFlags>();
  });

  it('gives the form the validity: the native flag of each native name, customError for the others, and the first message', () => {
    const internals = fakeInternals();
    const anchor = document.createElement('button');

    writeFormValidity(internals, [{ name: 'valueMissing', message: 'Required' }, { name: 'noSundays', message: 'Sunday' }], anchor);
    writeFormValidity(internals, [{ name: 'tooLong', message: 'Too long' }], undefined);
    writeFormValidity(internals, NO_FORM_ERRORS, anchor);
    writeFormValidity(internals, [{ name: 'odd', message: '' }], undefined);

    expect(internals.setValidity).toHaveBeenNthCalledWith(1, { valueMissing: true, customError: true }, 'Required', anchor);
    expect(internals.setValidity).toHaveBeenNthCalledWith(2, { tooLong: true }, 'Too long', undefined);
    expect(internals.setValidity).toHaveBeenNthCalledWith(3, {});
    expect(internals.setValidity).toHaveBeenNthCalledWith(4, { customError: true }, 'This value is not valid.', undefined);
  });

  it('gives the browser the first message that is not empty, else a default one, since it takes no empty message for an error', () => {
    expect(validityMessage([{ name: 'odd', message: '' }, { name: 'tooLong', message: 'Too long' }])).toBe('Too long');
    expect(validityMessage([{ name: 'odd', message: '' }])).toBe('This value is not valid.');
  });

  it('adds and removes the custom states of the element', () => {
    const internals = fakeInternals();

    writeState(internals, 'touched', true);
    expect(internals.states.has('touched')).toBe(true);
    writeState(internals, 'touched', false);
    expect(internals.states.has('touched')).toBe(false);
  });

  it('tells the native fields by their tag, never a component declaring a setCustomValidity of its own', () => {
    class Impostor extends HTMLElement {
      public setCustomValidity(): void { }
    }
    customElements.define('x-impostor-field', Impostor);
    const extended = document.createElement('input', { is: 'x-not-defined' });

    expect(isNativeFormField(document.createElement('input'))).toBe(true);
    expect(isNativeFormField(document.createElement('select'))).toBe(true);
    expect(isNativeFormField(document.createElement('textarea'))).toBe(true);
    expect(isNativeFormField(extended)).toBe(true);
    expect(isNativeFormField(new Impostor())).toBe(false);
    expect(isNativeFormField(document.createElement('button'))).toBe(false);
    expect(isNativeFormField(document.createElement('div'))).toBe(false);
  });

  it('reads the value of a native field as Angular gives it', () => {
    const checkbox = input('checkbox');
    checkbox.checked = true;
    const select = document.createElement('select');
    select.multiple = true;
    select.innerHTML = '<option value="a" selected>A</option><option value="b">B</option><option value="c" selected>C</option>';
    const textarea = document.createElement('textarea');
    textarea.value = 'text';

    expect(readNativeValue(checkbox)).toBe(true);
    expect(readNativeValue(input('number', '4.5'))).toBe(4.5);
    expect(readNativeValue(input('number', ''))).toBeNull();
    expect(readNativeValue(input('range', '7'))).toBe(7);
    expect(readNativeValue(input('text', 'abc'))).toBe('abc');
    expect(readNativeValue(select)).toEqual(['a', 'c']);
    expect(readNativeValue(document.createElement('select'))).toBe('');
    expect(readNativeValue(textarea)).toBe('text');
  });

  it('reads the value of the radio chosen in the group of a radio, null when none is', () => {
    const root = document.createElement('div');
    root.innerHTML = `<input type="radio" name="size" value="s"><input type="radio" name="size" value="m">
      <form><input type="radio" name="size" value="other form" checked></form>
      <input type="radio" name="color" value="other name" checked><input type="radio" value="no name"><input type="radio" value="no name" checked>`;
    const [small, medium, , , unnamed] = root.querySelectorAll('input');
    expect([small, medium, unnamed].map(readNativeValue)).toEqual([null, null, null]);

    medium.checked = true;
    expect([small, medium].map(readNativeValue)).toEqual(['m', 'm']);
    expect(readNativeValue(input('radio', 'alone'))).toBeNull();
  });

  it('tells the radios of a group from another field of the same name', () => {
    const [first, second, checkbox] = [input('radio'), input('radio'), input('checkbox')];
    first.name = second.name = checkbox.name = 'size';

    expect([isSameRadioGroup(first, second), isSameRadioGroup(first, checkbox)]).toEqual([true, false]);
  });

  it('tells the elements a component holds, in its shadow root and in the ones inside, from the ones outside', () => {
    const host = document.createElement('div');
    const slotted = host.appendChild(document.createElement('input'));
    const inner = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const deep = inner.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
    const outside = document.createElement('div').attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));

    expect([host, slotted, inner, deep].map(element => holdsElement(host, element))).toEqual([true, true, true, true]);
    expect([outside, document.createElement('input')].map(element => holdsElement(host, element))).toEqual([false, false]);
  });

  it('finds the first element a component shows taking the focus, neither hidden, disabled nor inert', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<p>text</p><a>no link</a><input type="hidden"><button disabled>1</button><button tabindex="-1">2</button>
      <div inert><button>3</button></div><div style="display: none"><button>4</button></div><button style="visibility: hidden">5</button>
      <svg tabindex="0"></svg>`;
    expect(findFocusable(host)).toBeUndefined();

    const last = root.appendChild(document.createElement('div'));
    last.tabIndex = 0;
    expect(findFocusable(host)).toBe(last);

    const inner = document.createElement('div');
    root.insertBefore(inner, last);
    const select = inner.attachShadow({ mode: 'open' }).appendChild(document.createElement('select'));
    expect(findFocusable(host)).toBe(select);
    inner.setAttribute('inert', '');
    expect(findFocusable(host)).toBe(last);
    host.remove();
  });

  it('finds the element taking the focus among the ones given to a slot, else in its fallback content', () => {
    const host = document.body.appendChild(document.createElement('div'));
    host.attachShadow({ mode: 'open' }).innerHTML = '<div><slot><button>fallback</button></slot></div>';
    expect(findFocusable(host)?.textContent).toBe('fallback');

    host.innerHTML = '<span>label</span><span><input></span>';
    expect(findFocusable(host)).toBe(host.querySelector('input'));
    host.remove();
  });

  it('finds the element taking the focus in a form, and after it, whatever the names of its fields, which the browser gives in place of its members', () => {
    const host = document.body.appendChild(document.createElement('div'));
    host.attachShadow({ mode: 'open' }).innerHTML = '<form><input></form><button></button>';
    const form = host.shadowRoot!.querySelector('form')!;
    const field = form.querySelector('input')!;
    // happy-dom keeps the members of the form
    for (const name of ['shadowRoot', 'firstElementChild', 'nextElementSibling', 'hasAttribute', 'matches', 'checkVisibility']) {
      Object.defineProperty(form, name, { configurable: true, value: field });
    }

    expect(findFocusable(host)).toBe(field);
    field.type = 'hidden';
    expect(findFocusable(host)).toBe(host.shadowRoot!.querySelector('button'));
    Object.defineProperty(form, 'getRootNode', { configurable: true, value: field });
    expect(holdsElement(host, form)).toBe(true);
    host.remove();
  });

  it('reads the files of a file field, which the validators count, rather than the path the browser makes up', () => {
    const field = input('file');
    const transfer = new DataTransfer();
    transfer.items.add(new File(['a'], 'one.png'));
    field.files = transfer.files;

    expect(readNativeValue(field)).toBe(field.files);
    expect((readNativeValue(field) as FileList)[0].name).toBe('one.png');
    expect(findFormErrors([maxLength(1), required()], readNativeValue(field))).toBe(NO_FORM_ERRORS);
    expect(findFormErrors([required()], readNativeValue(input('file')))).toHaveLength(1);
  });

  it('reads the error its own constraints give a native field, with the message of the browser, after clearing the custom one', () => {
    const field = {
      setCustomValidity: vi.fn(),
      validity: { valueMissing: false, typeMismatch: true, customError: false },
      validationMessage: 'Enter an email address.'
    } as unknown as HTMLInputElement;

    expect(readNativeErrors(field)).toEqual([{ name: 'typeMismatch', message: 'Enter an email address.' }]);
    expect(field.setCustomValidity).toHaveBeenCalledWith('');
    expect(readNativeErrors({ setCustomValidity: vi.fn(), validity: {}, validationMessage: '' } as unknown as HTMLInputElement)).toBe(NO_FORM_ERRORS);
  });
});
