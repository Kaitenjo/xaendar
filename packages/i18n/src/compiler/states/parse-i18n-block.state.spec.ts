import { ASTNodeType, createRegistry, type ASTNode, type ExtensionNode } from '@xaendar/compiler/extension';
import { parseTemplate } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../constants/i18n-extension.constant';

const registry = createRegistry([i18nExtension]);
const parse = (template: string) => parseTemplate(template, registry);
const parseBlock = (template: string) => parse(template)[0] as ExtensionNode;
const values = (nodes: readonly ASTNode[]) => nodes.map(node => node.type === ASTNodeType.Text ? node.value : node.type === ASTNodeType.Interpolation ? `{${node.expression.getText()}}` : ASTNodeType[node.type]);

describe('parseI18nBlock', () => {
  describe('a @plural', () => {
    it('reads its parameter, its cases, its categories and its other, in the order they are written', () => {
      const node = parseBlock('@plural (cart.count()) {\n  @one { One item }\n  @case (0) { Empty }\n  @case (1.5) { } @other { { cart.count() } items }\n}');

      expect(node).toMatchObject({ type: ASTNodeType.Extension, extension: '@xaendar/i18n', kind: 'plural', children: [] });
      expect(node.parameters.map(({ text }) => text)).toEqual(['cart.count()']);
      expect(node.branches.map(({ kind, parameters }) => [kind, parameters.map(({ text }) => text)])).toEqual([['one', []], ['case', ['0']], ['case', ['1.5']], ['other', []]]);
      expect(node.data).toEqual({});
    });

    it('trims the whitespace laying out the content of each branch', () => {
      const node = parseBlock('@plural (n) { @one {\n   One  <b> item </b>\n } @other { { n } items } @few { } @many {   } }');

      expect(node.branches.map(({ children }) => values(children))).toEqual([['One  ', 'Element'], ['{n}', ' items'], [], []]);
    });

    it('leaves no empty text around the elements of a branch inside a <pre>, where whitespace is content', () => {
      const [element] = parse('<pre>@plural (n) {\n  @one {\n <b>x</b>\n }\n  @other { }\n}</pre>') as unknown as Array<{ children: ExtensionNode[] }>;

      expect(element.children[0].branches.map(({ children }) => values(children))).toEqual([['Element'], []]);
    });

    it('keeps what is not ASCII whitespace at the ends of a branch', () => {
      const node = parseBlock('@plural (n) { @other { \u00A0a\u00A0 } }');

      expect(node.branches[0].children.map(child => child.type === ASTNodeType.Text && child.value)).toEqual(['\u00A0a\u00A0']);
    });

    it('keeps the i18n value of its second parameter', () => {
      const template = '@plural (n, "cart items|shown in the header@@cart.header") { @other { } }';
      const node = parseBlock(template);

      expect(node.data.marker).toEqual({ meaning: 'cart items', description: 'shown in the header', id: 'cart.header', span: { start: template.indexOf('"'), end: template.indexOf('"', template.indexOf('"') + 1) + 1 } });
    });

    it('is parsed inside an element, and an element of its branches holds anything an element holds', () => {
      const [element] = parse('<p>@plural (n) { @other { <a href="#">{ n }</a> <b class="x">y</b> } }</p>') as unknown as Array<{ children: ExtensionNode[] }>;

      expect(element.children[0].kind).toBe('plural');
    });
  });

  describe('a @select', () => {
    it('reads its keys, and its other', () => {
      const node = parseBlock('@select (user.gender(), \'user|The gender\') { @other { They } @case (\'female\') { She } @case ("male") { He } @case (\'non-binary_1\') { } }');

      expect(node).toMatchObject({ kind: 'select', children: [] });
      expect(node.branches.map(({ kind, parameters }) => [kind, parameters.map(({ text }) => text)])).toEqual([['other', []], ['case', ['\'female\'']], ['case', ['"male"']], ['case', ['\'non-binary_1\'']]]);
      expect(node.data.marker).toMatchObject({ meaning: 'user', description: 'The gender' });
    });
  });

  describe('errors', () => {
    it.each([
      ['no selector', '@plural () { @other { } }', 'Expected an expression', { start: 9, end: 9 }],
      ['three parameters', '@plural (a, b, c) { @other { } }', '@plural takes the value it selects on and, optionally, the i18n value of its message: write @plural (count, \'cart items|shown in the header@@cart.header\') { … }', { start: 15, end: 16 }],
      ['three parameters of a @select', '@select (a, \'b\', c) { @other { } }', '@select takes the value it selects on and, optionally, the i18n value of its message: write @select (gender, \'user profile|shown in the header@@profile.gender\') { … }', { start: 17, end: 18 }],
      ['a second parameter that is not a text', '@plural (a, b) { @other { } }', 'The second parameter of a @plural is the i18n value of its message, a text between quotes: write @plural (count,', { start: 12, end: 13 }],
      ['a second parameter that is a template literal', '@plural (a, `x`) { @other { } }', 'The second parameter of a @plural is the i18n value of its message', { start: 12, end: 15 }],
      ['an id that is not valid', '@plural (a, \'x@@a b\') { @other { } }', '"a b" is not a valid id of a message', { start: 12, end: 20 }],
      ['a @case with two values in a @plural', '@plural (a) { @case (1, 2) { } @other { } }', 'A @case of a @plural takes one value: write @case (0) { … }, one @case for each value', { start: 24, end: 25 }],
      ['a text in a @plural', '@plural (a) { @case (\'x\') { } @other { } }', 'A @case of a @plural takes a number written as it is, an integer or a decimal: write @case (0) { … }. To select on a text, write a @select', { start: 21, end: 24 }],
      ['a negative number in a @plural', '@plural (a) { @case (-1) { } @other { } }', 'A @case of a @plural takes a number written as it is', { start: 21, end: 23 }],
      ['a name in a @plural', '@plural (a) { @case (b) { } @other { } }', 'A @case of a @plural takes a number written as it is', { start: 21, end: 22 }],
      ['a number written twice in a @plural', '@plural (a) { @case (1) { } @case (1.0) { } @other { } }', '@case (1.0) is written twice in this @plural: write it once, as the first one is the one that is rendered', { start: 35, end: 38 }],
      ['a @plural with no @other', '@plural (a) { @one { } }', 'A @plural needs its @other: write @other { … } between its braces', { start: 0, end: 8 }],
      ['a category written twice', '@plural (a) { @one { } @one { } @other { } }', 'A @plural declares its @one once: write it once, or merge the two', { start: 23, end: 28 }],
      ['a number in a @select', '@select (a) { @case (1) { } @other { } }', 'A @case of a @select takes a key written as a text between quotes: write @case (\'female\') { … }. To select on a number, write a @plural', { start: 21, end: 22 }],
      ['a key that is not valid', '@select (a) { @case (\'a b\') { } @other { } }', '"a b" is not a valid key of a @select: the message of the catalogs writes it as it is, so write letters, digits, _ and - only, e.g. @case (\'female\') { … }', { start: 21, end: 26 }],
      ['a key written twice', '@select (a) { @case (\'a\') { } @case ("a") { } @other { } }', '@case ("a") is written twice in this @select', { start: 37, end: 40 }],
      ['a category in a @select', '@select (a) { @one { } @other { } }', 'A @select has no @one: its branches are @case, @other, e.g. @select (value) { @case … }', { start: 14, end: 19 }],
      ['a @case with two keys', '@select (a) { @case (\'a\', \'b\') { } @other { } }', 'A @case of a @select takes one value: write @case (\'female\') { … }, one @case for each value', { start: 26, end: 29 }],
      ['a text between the branches', '@plural (a) { x @other { } }', 'A @plural holds only its branches (@case, @zero, @one, @two, @few, @many, @other) between its braces', { start: 13, end: 16 }],
      ['a branch outside its block', '@one { }', '@one must be written between the braces of a @plural, which declares it, e.g. @plural (value) { @one { … } }', { start: 0, end: 5 }],
      ['a @case stacked on another one', '@plural (a) { @case (1) @case (2) { } @other { } }', '@case needs its own braces', { start: 24, end: 30 }]
    ])('rejects %s, on the culprit', (_description, template, detail, span) => {
      expect(() => parse(template)).toThrow(expect.objectContaining({ detail: expect.stringContaining(detail), span }));
    });

    it.each([
      ['a block', '@plural (a) { @other { @if (x) { y } } }', 'a block, a @let, a @render or a <template> cannot be written inside a branch of a @plural. Write it around the @plural instead, e.g. @if (visible()) { @plural (count()) { … } }', { start: 23, end: 36 }],
      ['a @let', '@select (a) { @other { @let x = 1; } }', 'cannot be written inside a branch of a @select. Write it around the @select instead', { start: 23, end: 34 }],
      ['a template', '@plural (a) { @other { <template row()></template> } }', 'cannot be written inside a branch of a @plural', undefined],
      ['another @plural', '@plural (a) { @other { @plural (b) { @other { } } } }', 'a @plural cannot be written inside a branch of a @plural. A @plural is a message of its own', { start: 23, end: 49 }],
      ['a @select', '@plural (a) { @other { @select (b) { @other { } } } }', 'a @select cannot be written inside a branch of a @plural', { start: 23, end: 49 }],
      ['an element marked with i18n', '@plural (a) { @other { <b i18n>x</b> } }', '<b> cannot be marked with i18n inside the message of a @plural', { start: 26, end: 30 }],
      ['an element with a structural directive', '@plural (a) { @other { a <b *hasRole>b</b> } }', '<b> cannot apply a structural directive inside the message of a @plural', undefined]
    ])('rejects %s in a branch', (_description, template, detail, span) => {
      expect(() => parse(template)).toThrow(expect.objectContaining({ detail: expect.stringContaining(detail), ...(span && { span }) }));
    });

    it('rejects a @plural written in the content of an element marked with i18n', () => {
      expect(() => parse('<p i18n>@plural (a) { @other { } }</p>')).toThrow(expect.objectContaining({ detail: expect.stringContaining('a @plural cannot be written inside <p>, marked with i18n. A @plural is a message of its own') }));
    });
  });
});
