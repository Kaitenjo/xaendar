// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FieldNaming } from './field-naming.model';

/**
 * Creates a component whose shadow root holds the given HTML, with its first native field.
 */
function createHost(html: string): { host: HTMLElement, field: HTMLInputElement } {
  const host = document.createElement('x-named');
  host.attachShadow({ mode: 'open' }).innerHTML = html;
  document.body.append(host);
  return { host, field: host.shadowRoot!.querySelector<HTMLInputElement>('input, select, textarea')! };
}

/**
 * The internals of a component, with a role of its own if given.
 */
function internalsOf(role: string | null = null): ElementInternals {
  return { role } as unknown as ElementInternals;
}

describe('FieldNaming', () => {
  const label = document.createElement('label');

  afterEach(() => document.body.replaceChildren());

  it('names the first native field with the labels of the component, and takes them back with them', () => {
    const { host, field } = createHost('<button>Clear</button><input type="text" />');
    const naming = new FieldNaming();

    naming.update(host, internalsOf(), undefined, '', '', [], false);
    expect(field.ariaLabelledByElements).toBeUndefined();

    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(field.ariaLabelledByElements).toEqual([label]);

    const other = document.createElement('label');
    naming.update(host, internalsOf(), undefined, '', '', [other], false);
    expect(field.ariaLabelledByElements).toEqual([other]);

    naming.update(host, internalsOf(), undefined, '', '', [], false);
    expect(field.ariaLabelledByElements).toBeNull();
  });

  it('writes the labels once while they stay the same', () => {
    const { host, field } = createHost('<input />');
    const write = vi.fn();
    Object.defineProperty(field, 'ariaLabelledByElements', { set: write });
    const naming = new FieldNaming();

    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    naming.update(host, internalsOf(), undefined, '', '', [label], true);

    expect(write).toHaveBeenCalledOnce();
  });

  it('writes the label and the description, the label instead of the ones of the page, and removes them once empty', () => {
    const { host, field } = createHost('<input />');
    const naming = new FieldNaming();
    const names = () => [field.getAttribute('aria-label'), field.getAttribute('aria-description'), field.ariaLabelledByElements];

    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    naming.update(host, internalsOf(), undefined, 'Search', 'Type a word.', [label], false);
    expect(names()).toEqual(['Search', 'Type a word.', null]);

    naming.update(host, internalsOf(), undefined, 'Find', '', [label], false);
    expect(names()).toEqual(['Find', null, null]);

    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(names()).toEqual([null, null, [label]]);
  });

  it('never names a hidden field', () => {
    const { host } = createHost('<input type="hidden" /><textarea></textarea>');

    new FieldNaming().update(host, internalsOf(), undefined, 'Notes', '', [label], false);

    expect(host.shadowRoot!.querySelector('input')!.hasAttribute('aria-label')).toBe(false);
    expect(host.shadowRoot!.querySelector('textarea')!.getAttribute('aria-label')).toBe('Notes');
  });

  it('leaves the name the component gives its field, and takes back its own once it gives one', () => {
    for (const html of ['<input aria-label="Own" />', '<input aria-labelledby="own" />', '<label>Own <input /></label>']) {
      const { host, field } = createHost(html);
      new FieldNaming().update(host, internalsOf(), undefined, '', '', [label], false);
      expect(field.ariaLabelledByElements, html).toBeUndefined();
    }

    // Empty, as a binding with no text yet
    const { host, field } = createHost('<input aria-label="" />');
    const naming = new FieldNaming();
    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(field.ariaLabelledByElements).toEqual([label]);

    field.setAttribute('aria-label', 'Own');
    naming.update(host, internalsOf(), undefined, 'Search', '', [label], false);
    expect([field.ariaLabelledByElements, field.getAttribute('aria-label')]).toEqual([null, 'Own']);

    field.removeAttribute('aria-label');
    naming.update(host, internalsOf(), undefined, 'Search', '', [label], false);
    expect(field.getAttribute('aria-label')).toBe('Search');
  });

  it('leaves the elements the component names its field with, and gives the labels again once they are gone', () => {
    const { host, field } = createHost('<input />');
    const naming = new FieldNaming();
    const own = document.createElement('b');
    field.ariaLabelledByElements = [own];
    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(field.ariaLabelledByElements).toEqual([own]);

    field.ariaLabelledByElements = null;
    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(field.ariaLabelledByElements).toEqual([label]);

    // An id written over the elements, which the browser then drops with it
    field.setAttribute('aria-labelledby', 'own');
    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    field.removeAttribute('aria-labelledby');
    field.ariaLabelledByElements = null;
    naming.update(host, internalsOf(), undefined, '', '', [label], false);
    expect(field.ariaLabelledByElements).toEqual([label]);
  });

  it('works on the anchor of the component, and on nothing when it is not a native field', () => {
    const { host, field } = createHost('<input /><select></select><button></button>');
    const naming = new FieldNaming();

    naming.update(host, internalsOf(), host.shadowRoot!.querySelector('button')!, 'Size', '', [label], true);
    expect(field.getAttributeNames()).toEqual([]);

    const select = host.shadowRoot!.querySelector('select')!;
    naming.update(host, internalsOf(), select, 'Size', '', [label], true);
    expect([field.getAttributeNames(), select.getAttributeNames()]).toEqual([[], ['aria-label', 'aria-invalid']]);
  });

  it('gives the name and the description of a component with a role to its internals, leaving its fields', () => {
    for (const attribute of [false, true]) {
      const { host, field } = createHost('<input type="radio" />');
      attribute && host.setAttribute('role', 'radiogroup');
      const internals = internalsOf(attribute ? null : 'radiogroup');
      const naming = new FieldNaming();

      naming.update(host, internals, undefined, 'Size', 'Choose one.', [label], true);
      expect([internals.ariaLabel, internals.ariaDescription, internals.ariaInvalid]).toEqual(['Size', 'Choose one.', undefined]);
      expect([field.ariaLabelledByElements, field.getAttributeNames()]).toEqual([undefined, ['type']]);

      naming.update(host, internals, undefined, '', '', [label], true);
      expect([internals.ariaLabel, internals.ariaDescription]).toEqual([null, null]);
    }
  });

  it('writes the texts in a DOM without ElementInternals, and nothing for a role there', () => {
    const { host, field } = createHost('<input />');
    const naming = new FieldNaming();
    naming.update(host, null, undefined, 'Search', '', [], true);
    expect([field.getAttribute('aria-label'), field.getAttribute('aria-invalid')]).toEqual(['Search', 'true']);

    host.setAttribute('role', 'search');
    naming.update(host, null, undefined, 'Search', '', [], true);
    expect(field.getAttributeNames()).toEqual([]);
  });

  it('moves what it gave to the field replacing the one it had', () => {
    const { host, field } = createHost('<input />');
    const naming = new FieldNaming();
    naming.update(host, internalsOf(), undefined, '', 'Type a word.', [label], true);

    const other = document.createElement('input');
    field.replaceWith(other);
    naming.update(host, internalsOf(), undefined, '', 'Type a word.', [label], true);

    expect([field.getAttributeNames(), field.ariaLabelledByElements]).toEqual([[], null]);
    expect([other.getAttribute('aria-description'), other.getAttribute('aria-invalid'), other.ariaLabelledByElements]).toEqual(['Type a word.', 'true', [label]]);
  });

  it('leaves the aria-invalid the component writes', () => {
    const { host, field } = createHost('<input aria-invalid="false" />');
    const naming = new FieldNaming();

    naming.update(host, internalsOf(), undefined, '', '', [], true);
    naming.update(host, internalsOf(), undefined, '', '', [], false);

    expect(field.getAttribute('aria-invalid')).toBe('false');
  });
});
