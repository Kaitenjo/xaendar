// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TemplateContentCheck } from './template-content-check.model';

const MESSAGE = '@@innerHtml is applied to an <article> the template gives content: the HTML replaces it, write the element empty, e.g. <article @@innerHtml(html="{ html }") />';

/**
 * Creates an element holding the HTML the directive wrote first, and its check.
 */
function create(html: string) {
  const element = document.createElement('article');
  element.innerHTML = html;
  return { element, check: new TemplateContentCheck(element) };
}

/**
 * Writes another HTML into the element, as the directive does when its HTML changes.
 */
function write(element: Element, check: TemplateContentCheck, html: string): void {
  check.beforeWrite();
  element.innerHTML = html;
  check.afterWrite();
}

describe('TemplateContentCheck', () => {
  it('throws when the template gave the element content after the HTML the directive wrote, which the HTML would replace', () => {
    const { element, check } = create('<b>a</b> b');

    expect(() => check.assert()).not.toThrow();
    element.append('fallback');
    expect(() => check.assert()).toThrow(MESSAGE);
  });

  it('counts the nodes of the HTML written last, another one written before the template rendered the element', () => {
    const { element, check } = create('<b>a</b>');

    write(element, check, '<b>a</b><i>b</i> c');
    expect(() => check.assert()).not.toThrow();

    write(element, check, '');
    expect(() => check.assert()).not.toThrow();
    element.append('fallback');
    expect(() => check.assert()).toThrow(MESSAGE);
  });

  it('remembers the content of the template another HTML replaced', () => {
    const { element, check } = create('<b>a</b>');
    element.append('fallback');

    write(element, check, '<b>c</b>');
    write(element, check, '<b>d</b>');

    expect(element.childNodes).toHaveLength(1);
    expect(() => check.assert()).toThrow(MESSAGE);
  });
});
