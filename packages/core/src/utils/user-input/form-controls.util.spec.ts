// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { selectOption, setChecked } from './form-controls.util';

/**
 * Creates an element in the body from the HTML given.
 */
function element<E extends Element>(html: string): E {
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = html;
  return container.firstElementChild as E;
}

/**
 * Records the `input` and `change` events of an element, with whether they bubble.
 */
function record(target: Element): string[] {
  const events = new Array<string>();
  for (const type of ['input', 'change']) {
    target.addEventListener(type, event => events.push(`${type}${event.bubbles ? ' bubbling' : ''}${event.composed ? ' composed' : ''}`));
  }

  return events;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('selectOption', () => {
  it('selects the option of the value given, dispatching input and change when the selection changed', () => {
    const select = element<HTMLSelectElement>('<select><option value="en">en</option><option value="it">it</option></select>');
    const events = record(select);

    selectOption(select, 'it');
    expect(select.value).toBe('it');
    expect(events).toEqual(['input bubbling composed', 'change bubbling']);
    selectOption(select, 'it');
    expect(events).toHaveLength(2);
  });

  it('selects the options of the values given in a <select multiple>, unselecting the others', () => {
    const select = element<HTMLSelectElement>('<select multiple><option value="a" selected>a</option><option value="b">b</option><option value="c">c</option></select>');
    const events = record(select);

    const selected = () => Array.from(select.options).filter(option => option.selected).map(option => option.value);

    selectOption(select, 'b', 'c');
    expect(selected()).toEqual(['b', 'c']);
    selectOption(select);
    expect(selected()).toEqual([]);
    expect(events).toHaveLength(4);
  });

  it('throws for what the user cannot select', () => {
    const select = element<HTMLSelectElement>('<select><option value="a">a</option><option value="b" disabled>b</option></select>');

    expect(() => selectOption(select, 'a', 'b')).toThrow('selectOption: a <select> without multiple selects one value, 2 given');
    expect(() => selectOption(select)).toThrow('selects one value, 0 given');
    expect(() => selectOption(select, 'c')).toThrow('selectOption: the <select> has no option of value "c" the user can select');
    expect(() => selectOption(select, 'b')).toThrow('selectOption: the <select> has no enabled option of value "b" the user can select');
    select.disabled = true;
    expect(() => selectOption(select, 'a')).toThrow('selectOption: the <select> is disabled');
  });

  it('throws for a <select> a disabled fieldset disables, not for one in its first legend', () => {
    const fieldset = element<HTMLFieldSetElement>('<fieldset disabled><legend><select><option value="a">a</option><option value="b">b</option></select></legend><select><option value="a">a</option><option value="b">b</option></select></fieldset>');
    const [inLegend, disabled] = Array.from(fieldset.querySelectorAll('select'));

    expect(() => selectOption(disabled, 'b')).toThrow('selectOption: the <select> is disabled');
    expect(disabled.value).toBe('a');
    selectOption(inLegend, 'b');
    expect(inLegend.value).toBe('b');
  });
});

describe('setChecked', () => {
  it('clicks a checkbox only when its state differs, dispatching input and change', () => {
    const checkbox = element<HTMLInputElement>('<input type="checkbox">');
    const events = record(checkbox);

    setChecked(checkbox);
    expect(checkbox.checked).toBe(true);
    setChecked(checkbox, true);
    expect(events).toHaveLength(2);
    setChecked(checkbox, false);
    expect(checkbox.checked).toBe(false);
    expect(events).toHaveLength(4);
  });

  it('checks a radio, unchecking the others of its group', () => {
    const container = element<HTMLElement>('<div><input type="radio" name="size" value="s" checked><input type="radio" name="size" value="m"></div>');
    const [small, medium] = Array.from(container.querySelectorAll('input'));

    setChecked(medium);
    expect([small.checked, medium.checked]).toEqual([false, true]);
  });

  it('leaves the state a listener of the click prevented', () => {
    const checkbox = element<HTMLInputElement>('<input type="checkbox">');
    checkbox.addEventListener('click', event => event.preventDefault());

    setChecked(checkbox);
    expect(checkbox.checked).toBe(false);
  });

  it('throws for an input that is not a checkbox nor a radio, a disabled one, and to uncheck a radio', () => {
    expect(() => setChecked(element('<input>'))).toThrow('setChecked: the <input> is of type "text", not a checkbox nor a radio');
    expect(() => setChecked(element('<input type="checkbox" disabled>'))).toThrow('setChecked: the checkbox is disabled');
    expect(() => setChecked(element('<input type="radio" checked>'), false)).toThrow('setChecked: the user cannot uncheck a radio');
  });

  it('throws for a radio or a checkbox a disabled fieldset disables, not for one in its first legend', () => {
    const fieldset = element<HTMLFieldSetElement>('<fieldset disabled><legend><input type="checkbox"></legend><input type="radio"></fieldset>');
    const [inLegend, disabled] = Array.from(fieldset.querySelectorAll('input'));

    expect(() => setChecked(disabled)).toThrow('setChecked: the radio is disabled');
    expect(disabled.checked).toBe(false);
    setChecked(inLegend);
    expect(inLegend.checked).toBe(true);
  });
});
