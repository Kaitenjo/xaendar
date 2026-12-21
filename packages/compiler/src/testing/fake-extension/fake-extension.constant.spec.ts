import { describe, expect, it, vi } from 'vitest';
import { compile, parseTemplate } from '../../compile/compile';
import { createRegistry } from '../../extension/utils/create-registry/create-registry.utils';
import { getKeywordContext } from '../../lexer/utils/keyword-context/keyword-context.utils';
import { formatTemplate } from '../../lexer/utils/template-format/template-format.utils';
import { Lexer } from '../../lexer/lexer/lexer';
import { TokenType } from '../../lexer/types/token-type.enum';
import { ASTNodeType } from '../../parser/types/node.enum';
import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import { compileWith } from '../utils/compile-with/compile-with.utils';
import { fakeExtension } from './fake-extension.constant';

const registry = createRegistry([fakeExtension]);
const options = { indent: '  ', indentWidth: 2, printWidth: 80 };

describe('the fake extension', () => {
  describe('lexing', () => {
    it('reads the keyword of a block, its parameters as a condition, its braces, and its branch', () => {
      const types = new Lexer('@shout (a) { x } @other { y }', registry).tokenize().map(token => token.type === TokenType.EXTENSION ? `${token.role}:${token.kind}` : TokenType[token.type]);

      expect(types).toEqual(['block:shout', 'CONDITION', 'BLOCK_OPEN', 'TEXT', 'BLOCK_CLOSE', 'branch:other', 'BLOCK_OPEN', 'TEXT', 'BLOCK_CLOSE']);
    });

    it('does not know its keywords without it, as any other keyword', () => {
      expect(() => new Lexer('@shout (a) { }').tokenize()).toThrow('Unknown flow-control keyword');
    });

    it('reads a word that is not one of its keywords as the compiler does', () => {
      expect(() => new Lexer('@shouting (a) { }', registry).tokenize()).toThrow('Unknown flow-control keyword');
      expect(() => new Lexer('@ (a) { }', registry).tokenize()).toThrow('Unknown flow-control keyword');
    });
  });

  describe('parsing', () => {
    it('parses a block with its parameters, its content and its branch', () => {
      const [node] = parseTemplate('@shout (name()) { <b>{loud}</b> } @other { nobody }', registry) as ExtensionNode[];

      expect(node).toMatchObject({ type: ASTNodeType.Extension, extension: '@acme/fake', kind: 'shout' });
      expect(node.parameters.map(({ text }) => text)).toEqual(['name()']);
      expect(node.branches.map(({ kind }) => kind)).toEqual(['other']);
    });

    it('declares the variable of the content, which no other declaration of the scope may take', () => {
      expect(() => parseTemplate('@shout (a) { @let loud = 1; }', registry)).toThrow('loud');
      expect(() => parseTemplate('@shout (a) { <b #loud></b> }', registry)).toThrow('loud');
      expect(() => parseTemplate('@shout (a) { } @other { @let loud = 1; }', registry)).not.toThrow();
      expect(() => parseTemplate('@let loud = 1; @shout (a) { { loud } }', registry)).not.toThrow();
    });

    it('parses a nested block, which declares the variable again in a scope of its own', () => {
      expect(() => parseTemplate('@shout (a) { @shout (loud) { {loud} } }', registry)).not.toThrow();
    });
  });

  describe('type-checking', () => {
    it('reports the errors of the nodes, each with where, and checks the other nodes', async () => {
      const { diagnostics } = await compileWith([fakeExtension], '@shout (a, b) { } @bang 0;');

      expect(diagnostics.map(({ message, span }) => [message.split('\n')[0], span])).toEqual([
        ['[TypeChecker] @shout takes one text between parentheses: write @shout (name) { … }', { start: 11, end: 12 }],
        ['[TypeChecker] @bang writes at least one mark: write @bang 1; or more', { start: 18, end: 26 }]
      ]);
    });

    it('checks the content of the block and of its branch', async () => {
      const { diagnostics } = await compileWith([fakeExtension], '@shout (a) { @bang 0; } @other { @bang 0; }');

      expect(diagnostics).toHaveLength(2);
    });
  });

  describe('generating', () => {
    it('imports the helpers of the extension only for a template using it', async () => {
      const withNode = await compileWith([fakeExtension], '@bang 1;');
      const without = await compileWith([fakeExtension], '<p>text</p>');

      expect(withNode.client).toContain('import { _shout, _shoutBang } from \'@acme/fake/runtime\';');
      expect(without.client).not.toContain('@acme/fake');
    });

    it('generates the same code as the compilation without the registry for a template without a node of the extension', async () => {
      const template = '<p>{name()}</p>@if (name()) { <b>{name()}</b> } @else { x }@for (item of items(); track item) { {item} }';
      const cache = { getOrInsert: vi.fn(), getImport: vi.fn(), set: vi.fn() };

      const plain = await compile(template, { signals: ['name', 'items'], cache });
      const extended = await compile(template, { signals: ['name', 'items'], cache, extensions: registry });

      expect(extended).toBe(plain);
    });
  });

  describe('the editor', () => {
    it('proposes its keywords where the extension says: its blocks in the content, its branch after its block', () => {
      const at = (source: string, withRegistry = true) => getKeywordContext(source, source.length, withRegistry ? registry : undefined);
      const content = at('<p></p>\n@');
      const afterBlock = at('@shout (a) { }\n@');
      const afterBranch = at('@shout (a) { } @other { }\n@');
      const afterElement = at('<p></p>\n@', false);

      expect(content?.extensions?.map(({ keyword }) => keyword)).toEqual(['shout', 'bang']);
      expect(afterBlock?.extensions?.map(({ keyword }) => keyword)).toEqual(['shout', 'other', 'bang']);
      expect(afterBranch?.extensions?.map(({ keyword }) => keyword)).toEqual(['shout', 'other', 'bang']);
      expect(afterElement?.extensions).toBeUndefined();
    });

    it('formats its block as the ones of the compiler, and leaves the construct reading its own lexer state as it is written', () => {
      expect(formatTemplate('@shout(a){<b>x</b>}@other{y}', options, registry)).toBe('@shout (a) {\n  <b>x</b>\n} @other {y}\n');
      expect(formatTemplate('@bang   3 ;', options, registry)).toBeUndefined();
      expect(formatTemplate('@shout(a){x}', options)).toBeUndefined();
    });
  });
});
