import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import { ASTNodeType } from '../../types/node.enum';
import type { ExtensionNode } from '../../types/nodes/extension-node.type';

const noop = () => [];
const noopGenerator = async () => undefined;

/**
 * An extension declaring blocks of each shape the generic parser reads.
 */
const extension: CompilerExtension = {
  name: 'plural',
  apiVersion: 1,
  lexer: {
    blocks: [
      { keyword: 'plural', branches: [{ keyword: 'one', required: true }, { keyword: 'many', parameters: 'optional', repeatable: true }] },
      { keyword: 'note', parameters: 'none', branches: [{ keyword: 'tail' }] },
      { keyword: 'maybe', parameters: 'optional' },
      { keyword: 'pick', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'few' }, { keyword: 'rest', required: true }] },
      { keyword: 'choose', body: 'branches', branches: [{ keyword: 'rest', required: true }] }
    ]
  },
  typeCheck: { plural: noop, note: noop, maybe: noop, pick: noop, choose: noop },
  clientGenerator: { plural: noopGenerator, note: noopGenerator, maybe: noopGenerator, pick: noopGenerator, choose: noopGenerator }
};
const registry = createRegistry([extension]);
const parse = (template: string) => parseTemplate(template, registry) as ExtensionNode[];

describe('parseExtensionBlock', () => {
  it('parses the keyword, its parameters split at the top-level commas, its content and its blocks, in the order written', () => {
    const source = '@plural (count(), [1, 2]) { <b></b> } @many (a) { x } @one { y } @many { z }';
    const [node] = parse(source);
    const spanOf = (text: string, from = 0) => ({ start: source.indexOf(text, from), end: source.indexOf(text, from) + text.length });

    expect(node).toMatchObject({ type: ASTNodeType.Extension, extension: 'plural', kind: 'plural', span: { start: 0, end: source.length } });
    expect(node.parameters.map(({ text, span }) => [text, span])).toEqual([['count()', spanOf('count()')], ['[1, 2]', spanOf('[1, 2]')]]);
    expect(node.children).toHaveLength(1);
    expect(node.branches.map(({ kind, parameters, children, span }) => [kind, parameters.map(({ text }) => text), children.length, span])).toEqual([
      ['many', ['a'], 1, spanOf('@many (a) { x }')],
      ['one', [], 1, spanOf('@one { y }')],
      ['many', [], 1, spanOf('@many { z }')]
    ]);
    expect(node.data).toEqual({});
  });

  it('parses a block with no parameters, or optional ones', () => {
    const [note, withNone, withSome] = parse('@note { a }@maybe { b }@maybe (c) { d }');

    expect(note.parameters).toEqual([]);
    expect(withNone.parameters).toEqual([]);
    expect(withSome.parameters.map(({ text }) => text)).toEqual(['c']);
  });

  it('rejects a keyword given parameters it does not take, on them', () => {
    expect(() => parse('@note (a) { }')).toThrow(expect.objectContaining({ detail: '@note takes no parameters: write @note { … }', span: { start: 7, end: 8 } }));
  });

  it('rejects a block declared twice though it does not repeat, on the second', () => {
    expect(() => parse('@plural (a) { } @one { } @one { }')).toThrow(expect.objectContaining({ detail: 'A @plural declares its @one once: merge the two blocks, or write the second in the first', span: { start: 25, end: 30 } }));
  });

  it('rejects a block missing the one it requires, on the keyword', () => {
    expect(() => parse('@plural (a) { }')).toThrow(expect.objectContaining({ detail: 'A @plural needs its @one: write @one { … } after its content', span: { start: 0, end: 8 } }));
  });

  it('rejects a parameter that is not an expression', () => {
    expect(() => parse('@plural (a, ) { } @one { }')).toThrow(expect.objectContaining({ span: { start: 12, end: 12 } }));
  });

  it('rejects a block of the extension that follows no block declaring it, on its keyword', () => {
    expect(() => parse('@plural (a) { } @one { } @tail { }')).toThrow(expect.objectContaining({ detail: '@tail must follow the content of a block that declares it, e.g. a @tail written right after the closing brace of the block it belongs to', span: { start: 25, end: 31 } }));
    expect(() => parse('@tail { }')).toThrow(expect.objectContaining({ detail: expect.stringContaining('@tail must follow the content of a block') }));
  });

  it('rejects a block that is not closed', () => {
    expect(() => parse('@maybe { a')).toThrow('Unexpected end of template: expected BLOCK_CLOSE');
  });

  describe('a block holding only its branches', () => {
    it('parses the branches between its braces, in the order written, the @case of the compiler among them', () => {
      const source = '@pick (n, \'a\') {\n  @case (1, 2) { one }\n  @rest { <b>x</b> }\n  @case (3) { }\n  @few { f }\n}';
      const [node] = parse(source);
      const spanOf = (text: string) => ({ start: source.indexOf(text), end: source.indexOf(text) + text.length });

      expect(node).toMatchObject({ type: ASTNodeType.Extension, kind: 'pick', children: [], span: { start: 0, end: source.length } });
      expect(node.parameters.map(({ text }) => text)).toEqual(['n', '\'a\'']);
      expect(node.branches.map(({ kind, parameters, children, span }) => [kind, parameters.map(({ text }) => text), children.length, span])).toEqual([
        ['case', ['1', '2'], 1, spanOf('@case (1, 2) { one }')],
        ['rest', [], 1, spanOf('@rest { <b>x</b> }')],
        ['case', ['3'], 0, spanOf('@case (3) { }')],
        ['few', [], 1, spanOf('@few { f }')]
      ]);
    });

    it('passes over the whitespace laying out the branches inside a <pre>, where whitespace is content', () => {
      const [element] = parse('<pre>@choose (a) {\n  @rest { x }\n}</pre>') as unknown as Array<{ children: ExtensionNode[] }>;

      expect(element.children).toHaveLength(1);
      expect(element.children[0].branches.map(({ kind }) => kind)).toEqual(['rest']);
    });

    it('parses a block of other branches inside another block', () => {
      const [node] = parse('<p>@choose (a) { @rest { x } }</p>') as unknown as Array<{ children: ExtensionNode[] }>;

      expect(node.children[0].branches.map(({ kind }) => kind)).toEqual(['rest']);
    });

    it.each([
      ['a branch written twice', '@pick (n) { @few { } @rest { } @few { } }', 'A @pick declares its @few once: write it once, or merge the two', { start: 31, end: 36 }],
      ['a branch missing', '@pick (n) { @case (1) { } }', 'A @pick needs its @rest: write @rest { … } between its braces', { start: 0, end: 6 }],
      ['a text', '@pick (n) { text @rest { } }', 'A @pick holds only its branches (@case, @few, @rest) between its braces, each one with its own braces: a text, an element or another block cannot be written there', { start: 11, end: 17 }],
      ['a block of the compiler', '@pick (n) { @if (a) { } @rest { } }', 'A @pick holds only its branches', { start: 12, end: 15 }],
      ['an element after a branch, not on the space between them', '@pick (n) { @rest { } <b></b> }', 'A @pick holds only its branches', { start: 22, end: 24 }],
      ['a case of a block that declares none', '@choose (n) { @case (1) { } @rest { } }', 'A @choose holds only its branches (@rest)', { start: 14, end: 20 }],
      ['a branch of another block', '@pick (n) { @rest { } @few { } @choose (a) { @rest { } } }', 'A @pick holds only its branches', { start: 31, end: 39 }],
      ['a branch another block declares', '@choose (n) { @few { } @rest { } }', 'A @choose has no @few: its branches are @rest, e.g. @choose (value) { @rest … }', { start: 14, end: 19 }],
      ['a case stacked on another one', '@pick (n) { @case (1) @case (2) { } @rest { } }', '@case needs its own braces: write @case (…) { … }, one per branch, with its values between the parentheses separated by commas', { start: 22, end: 28 }]
    ])('rejects %s, on it', (_description, template, detail, span) => {
      expect(() => parse(template)).toThrow(expect.objectContaining({ detail: expect.stringContaining(detail), span }));
    });

    it('rejects a block that is not closed', () => {
      expect(() => parse('@pick (n) { @rest { } ')).toThrow('Unexpected end of template: expected BLOCK_CLOSE');
    });

    it('tells where a branch of such a block is written when it is not', () => {
      expect(() => parse('@few { }')).toThrow(expect.objectContaining({ detail: '@few must be written between the braces of a @pick, which declares it, e.g. @pick (value) { @few { … } }' }));
      expect(() => parse('@rest { }')).toThrow(expect.objectContaining({ detail: '@rest must be written between the braces of a @pick, which declares it, e.g. @pick (value) { @rest { … } }' }));
    });
  });
});
