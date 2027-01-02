import { createRegistry, parseTemplate, validateExpression } from '@xaendar/compiler';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTemplateLintWarnings } from './template-lint-warnings';

vi.mock('@xaendar/compiler', async importOriginal => {
  const compiler = await importOriginal<typeof import('@xaendar/compiler')>();
  return { ...compiler, validateExpression: vi.fn(compiler.validateExpression) };
});

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * Gives the warnings of a template as the text they are reported on and their message.
 */
const warn = (source: string, registry?: ReturnType<typeof createRegistry>) => getTemplateLintWarnings(parseTemplate(source, registry), [], registry).map(({ span, message }) => [source.slice(span.start, span.end), message]);

describe('getTemplateLintWarnings of the text of the attributes', () => {
  it('warns about each expression written beside a text', () => {
    expect(warn('<a href="/users/{ user().id }">x</a>')).toEqual([
      ['{ user().id }', '{ user().id } is written as text: an attribute holds either a text or one expression. Write href="{ `/users/${user().id}` }", or, to keep the braces, href="{ \'/users/{ user().id }\' }".']
    ]);
    expect(warn('<my-card title="x {a}-{b}" @@tip(text="it\'s {a}") />').map(([text]) => text)).toEqual(['{a}', '{b}', '{a}']);
    expect(warn('<my-card title="x {a} {0}" />')[0][1]).toContain('title="{ `x ${a} {0}` }"');
    expect(warn('<my-card title="x {{ a }} {b}" />')).toEqual([
      ['{{ a }}', expect.stringContaining('Write title="{ `x ${a} ${b}` }", or, to keep the braces, title="{ \'x {{ a }} {b}\' }".')], ['{b}', expect.stringContaining('{b} is written as text')]
    ]);
    expect(warn('<my-card title="it\'s {a}" />')[0][1]).toContain('title="{ \'it\\\'s {a}\' }"');
  });

  it('writes the fix of the whole value in the first warning of the attribute only, reading each expression once', () => {
    expect(warn('<p title="x {a}, {0} and { b }"></p>').map(([, message]) => message)).toEqual([
      '{a} is written as text: an attribute holds either a text or one expression. Write title="{ `x ${a}, {0} and ${b}` }", or, to keep the braces, title="{ \'x {a}, {0} and { b }\' }".',
      '{ b } is written as text: an attribute holds either a text or one expression.'
    ]);

    const messages = warn(`<p title="x ${'{a}'.repeat(3000)}"></p>`).map(([, message]) => message);
    expect(messages).toHaveLength(3000);
    expect(messages.join('').length).toBeLessThan(500_000);
    expect(vi.mocked(validateExpression)).toHaveBeenCalledTimes(3002);
  });

  it('warns on the whole value when its character references move its pieces', () => {
    expect(warn('<a href="/?a=1&amp;b={b}">x</a>').map(([text]) => text)).toEqual(['/?a=1&amp;b={b}']);
  });

  it('leaves alone an expression, the braces of anything else, and a value left out', () => {
    expect(warn('<a href="{ `/users/${ id() }` }" title="{ \'/users/{id}\' }" data-a="x {0} {}" data-b="[{&quot;id&quot;: 1}]" data-c="a {b: 1} {b c}" hidden>{ a }</a>')).toEqual([]);
  });
});

describe('getTemplateLintWarnings of the @for tracking an index', () => {
  const message = (tag: string, track = '$index') => `The rows are tracked by their index: when the items are sorted, or one is added or removed before others, <${tag}> keeps what the user wrote for another item. Track a key of the item, as in track item.id, or write track (${track}) when the items never change place.`;

  it('warns when the rows hold a field, however deep', () => {
    expect(warn('@for (item of items(); track $index) { <p>@if (item.open) { <input /> <my-card /> }</p> }')).toEqual([['$index', message('input')]]);
    expect(warn('@for (item of items(); track i; i = $index) { <textarea></textarea> }')).toEqual([['i', message('textarea', 'i')]]);
    expect(warn('@for (item of items(); track $index) { @plural (item.count) { @other { <select></select> } } }', createRegistry([i18nExtension]))).toEqual([['$index', message('select')]]);
  });

  it('leaves alone the rows without a field, the ones tracked otherwise, and the lists that never change', () => {
    expect(warn('@for (item of items(); track $index) { <p>{ item }</p> <my-card /> }')).toEqual([]);
    expect(warn('@for (item of items(); track item.id) { <input /> }\n@for (item of items()) { <input /> }\n@for (3) { <input /> }')).toEqual([]);
    expect(warn('@for (item of items(); track ($index)) { <input /> }\n@for (item of [1, 2]; track $index) { <input /> }\n@for (item of 3; track $index) { <input /> }')).toEqual([]);
  });
});

describe('getTemplateLintWarnings of the tags', () => {
  it('warns about a tag of no element, wherever it is written', () => {
    const message = '<usercard> is no element of HTML, SVG or MathML: the browser renders its content alone, with no style nor behavior. Write the selector of a component, which holds a hyphen, or an element that exists. If browsers have it, list it in customElements of xaendar.json.';

    expect(warn('<usercard />@if (a) { <p><usercard>x</usercard></p> }')).toEqual([['usercard', message], ['usercard', message]]);
    expect(warn('<svg><cirle r="1" /></svg>')).toEqual([['cirle', expect.stringContaining('<cirle> is no element')]]);
  });

  it('says nothing of a tag the patterns of customElements list', () => {
    const ast = parseTemplate('<gauge /><usercard />');

    expect(getTemplateLintWarnings(ast, [], undefined, ['sl-*', 'gauge']).map(({ message }) => message)).toEqual([expect.stringContaining('<usercard> is no element')]);
  });

  it('says nothing of the native elements, nor of the ones with a hyphen', () => {
    expect(warn('<user-card /><marquee>x</marquee><svg><clipPath id="a"><circle r="1" /></clipPath></svg><math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>')).toEqual([]);
  });
});
