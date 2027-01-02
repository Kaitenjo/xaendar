// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTextInput, submitImplicitly } from './implicit-submission.utils';

/**
 * Creates a form holding the given HTML, with the `id` of the submitter of each submission.
 */
function createForm(html: string): { form: HTMLFormElement, submitted: string[] } {
  const form = document.createElement('form');
  form.innerHTML = html;
  document.body.append(form);
  const submitted = new Array<string>();
  form.addEventListener('submit', event => {
    event.preventDefault();
    submitted.push((event as SubmitEvent).submitter?.id ?? '');
  });
  return { form, submitted };
}

describe('isTextInput', () => {
  it('tells an input holding a line of text, one of an unknown type included', () => {
    const input = document.createElement('input');
    const texts = ['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date', 'datetime-local', 'month', 'week', 'time'];
    const others = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'];

    expect(isTextInput(input)).toBe(true);
    expect([...texts, ...others].filter(type => {
      input.type = type;
      return isTextInput(input);
    })).toEqual(texts);
    expect(isTextInput(document.createElement('textarea'))).toBe(false);
  });
});

describe('submitImplicitly', () => {
  afterEach(() => document.body.replaceChildren());

  it('clicks the first submit button, a disabled one submitting nothing', () => {
    const { form, submitted } = createForm('<input /><button type="button">a</button><button id="first">b</button><button id="second">c</button>');
    submitImplicitly(form, document.createElement('x-field'));
    expect(submitted).toEqual(['first']);

    form.querySelector<HTMLButtonElement>('#first')!.disabled = true;
    submitImplicitly(form, document.createElement('x-field'));
    expect(submitted).toEqual(['first']);
  });

  it('submits a form without a submit button only when it has no other field of text', () => {
    const field = document.createElement('x-field');
    const other = document.createElement('x-other');
    const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox' });
    const { form, submitted } = createForm('');
    // happy-dom leaves the form-associated elements out of `form.elements`
    let elements = new Array<Element>();
    const read = vi.spyOn(HTMLFormElement.prototype, 'elements', 'get').mockImplementation(() => elements as never);

    for (elements of [[field, checkbox], [field, document.createElement('input')], [other, field]]) {
      submitImplicitly(form, field);
    }
    read.mockRestore();
    expect(submitted).toHaveLength(1);
  });
});
