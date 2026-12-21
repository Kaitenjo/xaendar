// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const { activeElement } = await import('./focus.util');
const { clearText, typeText } = await import('./text-entry.util');

/**
 * Creates a field in the body from the HTML given.
 */
function field<F extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement>(html: string): F {
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = html;
  return container.querySelector('input, textarea') as F;
}

/**
 * Records the events of a field, as `<type>`, `<type> <key>` for the keyboard and `<type> <inputType> <data> <value>`
 * for the input events, `-` standing for a data `null`.
 */
function record(target: HTMLElement): string[] {
  const events = new Array<string>();
  for (const type of ['keydown', 'keyup', 'beforeinput', 'input', 'change', 'focus']) {
    target.addEventListener(type, event => {
      if (event instanceof KeyboardEvent) {
        events.push(`${type} ${event.key}`);
      } else if (event instanceof InputEvent) {
        // happy-dom gives an empty data where the browser gives null
        events.push(`${type} ${event.inputType} ${event.data || '-'} ${(target as HTMLInputElement).value}`);
      } else {
        events.push(type);
      }
    });
  }

  return events;
}

afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('typeText', () => {
  it('focuses the field and types each character: keydown, beforeinput, the value, input and keyup, then change', () => {
    const input = field('<input value="x">');
    const events = record(input);

    typeText(input, 'aB');
    expect(activeElement()).toBe(input);
    expect(input.value).toBe('xaB');
    expect(events).toEqual([
      'focus',
      'keydown a', 'beforeinput insertText a x', 'input insertText a xa', 'keyup a',
      'keydown B', 'beforeinput insertText B xa', 'input insertText B xaB', 'keyup B',
      'change'
    ]);
  });

  it('dispatches input events bubbling out of the shadow roots, and the keys with Shift for a letter in uppercase', () => {
    const host = document.body.appendChild(document.createElement('x-host'));
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<input>';
    const seen = new Array<Event>();
    host.addEventListener('input', event => seen.push(event));
    host.addEventListener('keydown', event => seen.push(event));

    typeText(root.querySelector('input')!, 'Q');
    const [keydown, input] = seen as [KeyboardEvent, InputEvent];
    expect([keydown.key, keydown.code, keydown.shiftKey]).toEqual(['Q', 'KeyQ', true]);
    expect([input.bubbles, input.composed, input.cancelable]).toEqual([true, true, false]);
  });

  it('inserts at the selection, replacing the text selected', () => {
    const input = field('<input value="hello world">');
    input.setSelectionRange(6, 11);

    typeText(input, 'you');
    expect(input.value).toBe('hello you');
    expect([input.selectionStart, input.selectionEnd]).toEqual([9, 9]);
  });

  it('replaces the whole value when told, an empty text leaving it as it is', () => {
    const input = field('<input value="old">');
    const events = record(input);

    typeText(input, 'new', { replace: true });
    expect(input.value).toBe('new');
    expect(events[2]).toBe('beforeinput insertText n old');
    typeText(input, '', { replace: true });
    expect(input.value).toBe('new');
  });

  it('types at the end of a field without selection, replacing its value when told', () => {
    const email = field('<input type="email" value="ada">');

    typeText(email, '@x.io');
    expect(email.value).toBe('ada@x.io');
    typeText(email, 'grace@y.io', { replace: true });
    expect(email.value).toBe('grace@y.io');
  });

  it('refuses the characters past maxLength, dispatching no input for them', () => {
    const input = field('<input maxlength="3" value="ab">');
    const events = record(input);

    typeText(input, 'cde');
    expect(input.value).toBe('abc');
    expect(events.filter(event => event.startsWith('input'))).toEqual(['input insertText c abc']);
    expect(events.filter(event => event.startsWith('keyup'))).toEqual(['keyup c', 'keyup d', 'keyup e']);
  });

  it('applies maxLength only to a <textarea> and the types of <input> holding free text, as a browser', () => {
    const limited = ['text', 'search', 'url', 'tel', 'email', 'password'].map(type => field(`<input type="${type}" maxlength="2">`));
    const textarea = field<HTMLTextAreaElement>('<textarea maxlength="2"></textarea>');
    const number = field('<input type="number" maxlength="2">');

    for (const item of [...limited, textarea, number]) {
      typeText(item, '123');
    }

    expect([...limited, textarea].map(item => item.value)).toEqual(new Array(7).fill('12'));
    expect(number.value).toBe('123');
  });

  it('inserts nothing for a character whose keydown or beforeinput a listener prevented, nor into a readOnly field', () => {
    const input = field('<input>');
    input.addEventListener('keydown', event => {
      if (event.key === '1') {
        event.preventDefault();
      }
    });
    input.addEventListener('beforeinput', event => {
      if ((event as InputEvent).data === '2') {
        event.preventDefault();
      }
    });
    const events = record(input);

    typeText(input, '123');
    expect(input.value).toBe('3');
    expect(events.filter(event => !event.startsWith('key'))).toEqual(['focus', 'beforeinput insertText 2 ', 'beforeinput insertText 3 ', 'input insertText 3 3', 'change']);

    const readOnly = field('<input readonly value="r">');
    const readOnlyEvents = record(readOnly);
    typeText(readOnly, 'x');
    expect(readOnly.value).toBe('r');
    expect(readOnlyEvents).toEqual(['focus', 'keydown x', 'keyup x']);
  });

  it('dispatches change only when the value changed, and not when told', () => {
    const input = field('<input maxlength="0">');
    const events = record(input);

    typeText(input, 'a');
    expect(events).not.toContain('change');
    const other = field<HTMLTextAreaElement>('<textarea></textarea>');
    const otherEvents = record(other);
    typeText(other, 'a', { change: false });
    expect(other.value).toBe('a');
    expect(otherEvents).not.toContain('change');
  });

  it('inserts a line break in a textarea, and presses Enter in an input, which submits its form', () => {
    const area = field<HTMLTextAreaElement>('<textarea></textarea>');
    const events = record(area);

    typeText(area, 'a\nb');
    expect(area.value).toBe('a\nb');
    expect(events).toContain('beforeinput insertLineBreak - a');

    const input = field('<form><input></form>');
    const submit = vi.fn((event: Event) => event.preventDefault());
    input.form!.addEventListener('submit', submit);
    typeText(input, 'go\n');
    expect(input.value).toBe('go');
    expect(submit).toHaveBeenCalledOnce();
  });

  it('sends the keyup to the field when the document has no active element', () => {
    const input = field('<input>');
    const events = record(input);
    // The field reads focused while typeText focuses it, then no element holds the focus
    vi.spyOn(document, 'activeElement', 'get').mockReturnValueOnce(input).mockReturnValueOnce(input).mockReturnValue(null);

    typeText(input, 'a', { change: false });
    expect(events).toEqual(['keydown a', 'beforeinput insertText a ', 'input insertText a a', 'keyup a']);
  });

  it('throws for a field that cannot take the focus', () => {
    const input = field('<input disabled>');

    expect(() => typeText(input, 'a')).toThrow('typeText: the <input> cannot take the focus');
  });
});

describe('clearText', () => {
  it('empties the field as Backspace over its whole value does, then dispatches change', () => {
    const input = field('<input value="ada">');
    const events = record(input);

    clearText(input);
    expect(input.value).toBe('');
    expect(events).toEqual(['focus', 'keydown Backspace', 'beforeinput deleteContentBackward - ada', 'input deleteContentBackward - ', 'keyup Backspace', 'change']);
  });

  it('dispatches no input nor change for an empty field, and no change when told', () => {
    const input = field('<input>');
    const events = record(input);

    clearText(input);
    expect(events).toEqual(['focus', 'keydown Backspace', 'keyup Backspace']);

    const email = field('<input type="email" value="a@b.c">');
    const emailEvents = record(email);
    clearText(email, { change: false });
    expect(email.value).toBe('');
    expect(emailEvents).not.toContain('change');
  });

  it('throws for a field that cannot take the focus', () => {
    const area = field<HTMLTextAreaElement>('<textarea hidden></textarea>');

    expect(() => clearText(area)).toThrow('clearText: the <textarea> cannot take the focus');
  });
});
