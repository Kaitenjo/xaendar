import { describe, expect, it } from 'vitest';
import { getAttributeValueContext } from './attribute-value-context.utils';

/**
 * Returns the value context at the `|` marking the offset, or at the end of the template.
 */
const contextOf = (template: string) => {
  const offset = template.includes('|') ? template.indexOf('|') : template.length;
  return getAttributeValueContext(template.replace('|', ''), offset);
};

describe('getAttributeValueContext', () => {
  it.each([
    ['right after the quote', '<h1 i18n="', { tagName: 'h1', attribute: 'i18n', span: { start: 10, end: 10 } }],
    ['a partial value', '<h1 i18n="mean|ing">Hi</h1>', { tagName: 'h1', attribute: 'i18n', span: { start: 10, end: 14 } }],
    ['a name with a dot', '<h1 class="a" i18n.title="d', { tagName: 'h1', attribute: 'i18n.title', span: { start: 26, end: 27 } }],
    ['a name on a new line', '<h1\n  i18n="x', { tagName: 'h1', attribute: 'i18n', span: { start: 12, end: 13 } }],
    ['an element after others', '<div><a href="x" i18n="', { tagName: 'a', attribute: 'i18n', span: { start: 23, end: 23 } }]
  ])('finds the attribute whose value is being written: %s', (_name, template, expected) => {
    expect(contextOf(template)).toEqual(expected);
  });

  it.each([
    ['no value', '<h1 i18n'],
    ['a value already closed', '<h1 i18n="x" '],
    ['a value of text', 'a ="b'],
    ['an event', '<h1 (click)="go'],
    ['a two-way binding', '<my-input [(value)]="go'],
    ['an attribute of a directive', '<h1 @@tooltip(text="go'],
    ['a template declaration', '<template row(item) a="b'],
    ['the text of a tag', '<h1>a="b'],
    ['a name that touches the tag', '<h1="a'],
    ['a template with no tag', ' i18n="a'],
    ['a template that cannot be read up to there', '<h1 title="a" class=\'b\' i18n="x']
  ])('finds none: %s', (_name, template) => {
    expect(contextOf(template)).toBeUndefined();
  });

  it('finds the start of the name in linear time, after a long run of name characters', () => {
    const start = performance.now();

    expect(contextOf(`<div ${'a'.repeat(200_000)}="`)?.attribute).toHaveLength(200_000);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
