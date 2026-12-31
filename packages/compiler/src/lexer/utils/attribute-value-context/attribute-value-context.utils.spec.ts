import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../../internals/src/testing/time-growth.testing';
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
    ['the code of an expression of a directive', '<a @@link(to="{ ad'],
    ['a comment of an expression', '<a @@link(to="{ /* \'us'],
    ['a string an expression closed', '<a @@link(to="{ \'/us\' '],
    ['a string of a call', '<a @@link(to="{ path(\'us'],
    ['a string of an array', '<a @@link(to="{ [\'us'],
    ['a template literal after a substitution', '<a @@link(to="{ `/users/${id}/ed'],
    ['an event of a directive', '<a @@link((followed)="go'],
    ['a conditional binding of the element', '<a @if (a) { href="/us'],
    ['the condition of a conditional binding of a directive', '<a @@link(@if (a = "x'],
    ['a template declaration', '<template row(item) a="b'],
    ['the text of a tag', '<h1>a="b'],
    ['a name that touches the tag', '<h1="a'],
    ['a template with no tag', ' i18n="a'],
    ['a template that cannot be read up to there', '<h1 title="a" class=\'b\' i18n="x']
  ])('finds none: %s', (_name, template) => {
    expect(contextOf(template)).toBeUndefined();
  });

  it.each([
    ['a directive', '<a @@link(to="/us|er")>x</a>', { attribute: 'to', directive: 'link', span: { start: 14, end: 17 }, text: '/us' }],
    ['nothing written yet', '<a @@link(to="|', { attribute: 'to', directive: 'link', span: { start: 14, end: 14 }, text: '' }],
    ['a later argument', '<a @@link(to="/a" replace="t', { attribute: 'replace', directive: 'link', text: 't' }],
    ['the last directive of the element', '<a @@tooltip(text="a") @@legacy:link(to="/us', { attribute: 'to', directive: 'legacy:link', text: '/us' }],
    ['a structural directive', '<a *link(to="/us', { attribute: 'to', directive: 'link', text: '/us' }],
    ['a branch of a conditional binding', '<a @@link(@if (a) {to="/us', { attribute: 'to', directive: 'link', text: '/us' }],
    ['a string of an expression', '<a @@link(to="{ \'/us|\' }")>', { attribute: 'to', directive: 'link', quote: '\'', span: { start: 17, end: 20 }, text: '/us' }],
    ['a string an operator chooses', '<a @@link(to="{ admin() ? \'/admin\' : \'/u', { attribute: 'to', directive: 'link', quote: '\'', text: '/u' }],
    ['a template literal', '<a @@link(to="{ `/us', { attribute: 'to', directive: 'link', quote: '`', text: '/us' }],
    ['a string of a branch', '<a @@link(@if (a) { to="{ \'/us', { attribute: 'to', directive: 'link', quote: '\'', text: '/us' }]
  ])('finds the argument of a directive whose value is being written: %s', (_name, template, { text, ...expected }) => {
    const context = contextOf(template);

    expect(context).toMatchObject({ tagName: 'a', ...expected });
    expect(context?.quote).toBe('quote' in expected ? expected.quote : undefined);
    expect(template.replace('|', '').slice(context!.span.start, context!.span.end)).toBe(text);
  });

  it('finds the start of the name in linear time, after a long run of name characters', () => {
    const read = (length: number): ReturnType<typeof contextOf> => contextOf(`<div ${'a'.repeat(length)}="`);

    expect(read(200_000)?.attribute).toHaveLength(200_000);
    expect(isLinear(read, 25_000)).toBe(true);
  });
});
