// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertFieldModel, type FieldModel, isEditedField, readField, writeField, writeServerField } from './field-value.utils';

/**
 * Adds to the page the element an HTML text writes.
 */
function element<Field extends HTMLElement = HTMLInputElement>(html: string): Field {
  document.body.insertAdjacentHTML('beforeend', html);
  return document.body.lastElementChild as Field;
}

describe('field-value.utils', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each<[string, FieldModel]>([
    ['<input>', 'value'],
    ['<input type="radio">', 'value'],
    ['<input type="CHECKBOX">', 'checked'],
    ['<input type="number">', 'valueAsNumber'],
    ['<input type="number">', 'value'],
    ['<input type="date">', 'valueAsNumber'],
    ['<textarea></textarea>', 'value'],
    ['<select></select>', 'value'],
    ['<select multiple></select>', 'values']
  ])('accepts the model of the element: %s, %s', (html, name) => {
    expect(() => assertFieldModel(element(html), [name])).not.toThrow();
  });

  it.each<[string, FieldModel[], string]>([
    ['<input>', ['checked'], '@@fieldValue on <input type="text"> takes [(value)], not [(checked)]'],
    ['<input type="number">', ['checked'], '@@fieldValue on <input type="number"> takes [(valueAsNumber)] or [(value)], not [(checked)]'],
    ['<input type="checkbox">', ['value', 'checked'], '@@fieldValue on <input type="checkbox"> takes [(checked)], not [(value)] and [(checked)]'],
    ['<select multiple></select>', ['value'], '@@fieldValue on <select multiple> takes [(values)], not [(value)]'],
    ['<textarea></textarea>', [], '@@fieldValue on <textarea> takes [(value)], not a signal holding undefined, or none'],
    ['<input type="file">', ['value'], '@@fieldValue cannot follow the value of <input type="file">: the browser lets only the user choose files, read them in a (change) listener'],
    ['<div></div>', ['value'], '@@fieldValue cannot follow the value of <div>: it follows an <input>, a <select> or a <textarea>; a component has its own [(value)]']
  ])('refuses the models the element does not have: %s, %j', (html, bound, message) => {
    expect(() => assertFieldModel(element(html), bound)).toThrow(message);
  });

  it('reads and writes a text, without writing the one the field holds', () => {
    const input = element('<input value="Ada">');
    const write = vi.spyOn(input, 'value', 'set');
    writeField(input, 'value', 'Ada');
    expect(write).not.toHaveBeenCalled();

    writeField(input, 'value', 'Grace');
    expect([readField(input, 'value', ''), input.getAttribute('value')]).toEqual(['Grace', 'Ada']);
    writeField(input, 'value', null);
    expect(input.value).toBe('');
  });

  it('reads a number, null when there is none, and empties the field for null', () => {
    const input = element('<input type="number">');
    expect(readField(input, 'valueAsNumber', 1)).toBeNull();
    writeField(input, 'valueAsNumber', 36);
    expect([input.value, readField(input, 'valueAsNumber', null)]).toEqual(['36', 36]);
    writeField(input, 'valueAsNumber', null);
    expect(input.value).toBe('');
  });

  it('reads and writes a checkbox', () => {
    const input = element('<input type="checkbox">');
    writeField(input, 'checked', true);
    expect([input.checked, readField(input, 'checked', false)]).toEqual([true, true]);
  });

  it('reads the radio chosen in the group from each of its radios, and what it is given when none is', () => {
    const form = element('<form><input type="radio" name="plan" value="free"><input type="radio" name="plan" value="pro"></form>');
    const [free, pro] = form.querySelectorAll('input');
    expect(readField(free, 'value', 'nothing')).toBe('nothing');

    writeField(free, 'value', 'pro');
    writeField(pro, 'value', 'pro');
    expect([free.checked, pro.checked, readField(free, 'value', null), readField(pro, 'value', null)]).toEqual([false, true, 'pro', 'pro']);
  });

  it('reads and writes the options of a multiple select, giving the same array back for the same ones', () => {
    const select = element<HTMLSelectElement>('<select multiple><option>a</option><option>b</option><option>c</option></select>');
    writeField(select, 'values', ['c', 'a']);
    expect(readField(select, 'values', [])).toEqual(['a', 'c']);

    const current = ['c', 'a'];
    expect(readField(select, 'values', current)).toBe(current);
    expect(readField(select, 'values', ['a', 'b'])).toEqual(['a', 'c']);
    expect(readField(select, 'values', ['a'])).toEqual(['a', 'c']);
    expect(readField(select, 'values', undefined)).toEqual(['a', 'c']);
  });

  it('tells the fields changed since their HTML was written', () => {
    const text = element('<input value="Ada">');
    const number = element('<input type="number">');
    const bio = element<HTMLTextAreaElement>('<textarea>first</textarea>');
    const terms = element('<input type="checkbox" checked>');
    const plan = element('<input type="radio">');
    const marked = element<HTMLSelectElement>('<select><option>a</option><option selected>b</option></select>');
    const plain = element<HTMLSelectElement>('<select><option>a</option><option>b</option></select>');
    const tags = element<HTMLSelectElement>('<select multiple size="2"><option>a</option><option>b</option></select>');
    // happy-dom chooses the first option whatever the HTML says
    marked.options[1].selected = true;
    const fields = [text, number, bio, terms, plan, marked, plain, tags];
    expect(fields.map(isEditedField)).toEqual(fields.map(() => false));

    text.value = '';
    number.value = '40';
    bio.value = 'second';
    terms.checked = false;
    plan.checked = true;
    marked.value = 'a';
    plain.value = 'b';
    tags.options[1].selected = true;
    expect(fields.map(isEditedField)).toEqual(fields.map(() => true));
  });

  it.each([
    ['<input type="range">', '50', '30'],
    ['<input type="range" min="0" max="100" value="150">', '100', '70']
  ])('does not take for a change the value the browser corrected: %s', (html, corrected, changed) => {
    const range = element(html);
    range.value = corrected;
    // happy-dom corrects no value: the new input gets here the one a browser gives it
    const create = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const first = create(tag) as HTMLInputElement;
      return Object.defineProperty(first, 'value', { get: () => first.outerHTML === html ? corrected : '' });
    });
    expect(isEditedField(range)).toBe(false);
    range.value = changed;
    expect(isEditedField(range)).toBe(true);
    spy.mockRestore();
  });

  it.each<[string, FieldModel, unknown, string]>([
    ['<input>', 'value', 'Ada', '<input value="Ada">'],
    ['<input>', 'value', null, '<input>'],
    ['<input type="number">', 'valueAsNumber', 36, '<input type="number" value="36">'],
    ['<input type="range">', 'valueAsNumber', 7, '<input type="range" value="7">'],
    ['<input type="number">', 'valueAsNumber', null, '<input type="number">'],
    ['<input type="date">', 'valueAsNumber', 0, '<input type="date">'],
    ['<input type="checkbox">', 'checked', true, '<input type="checkbox" checked="">'],
    ['<input type="checkbox" checked>', 'checked', false, '<input type="checkbox">'],
    ['<input type="radio" value="pro">', 'value', 'pro', '<input type="radio" value="pro" checked="">'],
    ['<input type="radio" value="free">', 'value', 'pro', '<input type="radio" value="free">'],
    ['<textarea></textarea>', 'value', 'a <b>', '<textarea>a &lt;b&gt;</textarea>'],
    ['<select></select>', 'value', 'a', '<select></select>']
  ])('writes in the HTML of the server what the field starts from: %s, %s, %j', (html, name, value, written) => {
    const field = element(html);
    writeServerField(field, name, value);
    expect(field.outerHTML).toBe(written);
  });
});
