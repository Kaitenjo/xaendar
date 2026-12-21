// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isPlainClick } from './plain-click.utils';

/**
 * Creates a link with the attributes given.
 */
function link(attributes: Record<string, string> = {}): HTMLAnchorElement {
  const element = document.createElement('a');
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

describe('isPlainClick', () => {
  it('is a click of the main button without modifier on a link opening in the page', () => {
    expect(isPlainClick(new MouseEvent('click', { button: 0 }), link())).toBe(true);
    expect(isPlainClick(new MouseEvent('click'), link({ target: '_SELF' }))).toBe(true);
  });

  it('leaves the other buttons and the modifier keys to the browser', () => {
    expect(isPlainClick(new MouseEvent('click', { button: 1 }), link())).toBe(false);
    for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
      expect(isPlainClick(new MouseEvent('click', { [key]: true }), link())).toBe(false);
    }
  });

  it('leaves a click prevented, a link opening elsewhere and a download', () => {
    const prevented = new MouseEvent('click', { cancelable: true });
    prevented.preventDefault();
    expect(isPlainClick(prevented, link())).toBe(false);
    expect(isPlainClick(new MouseEvent('click'), link({ target: '_blank' }))).toBe(false);
    expect(isPlainClick(new MouseEvent('click'), link({ download: '' }))).toBe(false);
  });
});
