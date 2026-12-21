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
      { keyword: 'maybe', parameters: 'optional' }
    ]
  },
  typeCheck: { plural: noop, note: noop, maybe: noop },
  clientGenerator: { plural: noopGenerator, note: noopGenerator, maybe: noopGenerator }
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
    const [note, withNone, withSome] = parse('@note { a } @maybe { b } @maybe (c) { d }');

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
});
