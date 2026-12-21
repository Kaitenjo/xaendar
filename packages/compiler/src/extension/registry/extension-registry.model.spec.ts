import { describe, expect, it } from 'vitest';
import { fakeExtension } from '../../testing/fake-extension/fake-extension.constant';
import type { CompilerExtension } from '../types/compiler-extension.type';
import { createRegistry } from '../utils/create-registry/create-registry.utils';
import { ExtensionRegistry } from './extension-registry.model';

const noop = () => [];
const noopGenerator = async () => undefined;

/**
 * An extension declaring a block, with every function its stages need.
 */
const block = (overrides: Partial<CompilerExtension> = {}): CompilerExtension => ({
  name: 'a',
  apiVersion: 1,
  lexer: { blocks: [{ keyword: 'mine' }] },
  typeCheck: { mine: noop },
  clientGenerator: { mine: noopGenerator },
  serverGenerator: { mine: () => undefined },
  ...overrides
});

describe('ExtensionRegistry', () => {
  describe('without extensions', () => {
    const registry = new ExtensionRegistry([]);

    it('is empty, with an empty key and no table', () => {
      expect(registry.isEmpty).toBe(true);
      expect(registry.key).toBe('');
      expect(registry.lexerStates.size).toBe(0);
      expect(registry.getKeyword('shout')).toBeUndefined();
      expect(registry.getRuntimeImports('client')).toEqual([]);
      expect(registry.getEditorKeywords()).toEqual([]);
      expect(() => registry.assertServerStages()).not.toThrow();
    });

    it('finds nothing for a node of an extension, which counts as interactive', () => {
      const node = { extension: 'x', kind: 'y' };

      expect(registry.getTypeChecker(node)).toBeUndefined();
      expect(registry.getClientGenerator(node)).toBeUndefined();
      expect(registry.getServerGenerator(node)).toBeUndefined();
      expect(registry.getWalker(node)).toBeUndefined();
      expect(registry.getParser('x', 'y')).toBeUndefined();
      expect(registry.getBlock('x', 'y')).toBeUndefined();
      expect(registry.isInteractive({ ...node } as never)).toBe(true);
    });
  });

  describe('with the fake extension', () => {
    const registry = createRegistry([fakeExtension]);

    it('declares the keywords of its blocks and of their branches', () => {
      expect(registry.isEmpty).toBe(false);
      expect(registry.getKeyword('shout')).toEqual({ extension: '@acme/fake', keyword: 'shout', kind: 'shout', role: 'block', parameters: 'required', state: undefined });
      expect(registry.getKeyword('other')).toEqual({ extension: '@acme/fake', keyword: 'other', kind: 'other', role: 'branch', parameters: 'none', parent: 'shout' });
      expect(registry.getKeyword('bang')).toMatchObject({ role: 'block', state: '@acme/fake:bang' });
      expect(registry.getKeyword('if')).toBeUndefined();
    });

    it('gives the lexer states by the qualified name', () => {
      expect([...registry.lexerStates.keys()]).toEqual(['@acme/fake:bang']);
    });

    it('gives what the extension declares for a kind', () => {
      const node = { extension: '@acme/fake', kind: 'shout' };

      expect(registry.getBlock('@acme/fake', 'shout')?.keyword).toBe('shout');
      expect(registry.getParser('@acme/fake', 'bang')).toBe(fakeExtension.parser!['bang']);
      expect(registry.getTypeChecker(node)).toBe(fakeExtension.typeCheck!['shout']);
      expect(registry.getClientGenerator(node)).toBe(fakeExtension.clientGenerator!['shout']);
      expect(registry.getServerGenerator(node)).toBe(fakeExtension.serverGenerator!['shout']);
      expect(registry.getWalker(node)).toBe(fakeExtension.walk!['shout']);
      expect(registry.getParser('@acme/fake', 'shout')).toBeUndefined();
    });

    it('tells the usage of a node: the one the extension gives, by a function or as it is', () => {
      const shout = (expression: string) => ({ extension: '@acme/fake', kind: 'shout', parameters: [{ expression: { kind: expression } }] }) as never;

      expect(registry.isInteractive({ extension: '@acme/fake', kind: 'bang' } as never)).toBe(false);
      expect(registry.isInteractive({ extension: '@acme/fake', kind: 'shout', parameters: [] } as never)).toBe(false);
      expect(registry.isInteractive(shout('identifier'))).toBe(true);
      // An extension saying nothing of a kind: interactive
      expect(registry.isInteractive({ extension: '@acme/fake', kind: 'none' } as never)).toBe(true);
    });

    it('lists the helpers of the extensions the template uses', () => {
      expect(registry.getRuntimeImports('client')).toEqual([{ module: '@acme/fake/runtime', names: ['_shout', '_shoutBang'] }]);
      expect(registry.getRuntimeImports('server', new Set(['@acme/fake']))).toEqual([{ module: '@acme/fake/server', names: ['_shoutUpper'] }]);
      expect(registry.getRuntimeImports('client', new Set(['other']))).toEqual([]);
    });

    it('lists the keywords for the editor, as the extension describes them, or by default', () => {
      expect(registry.getEditorKeywords()).toEqual([
        { extension: '@acme/fake', keyword: 'shout', context: 'content', detail: 'Renders its content with a text in capitals', insert: 'shout (${1:text}) {\n  $0\n}' },
        { extension: '@acme/fake', keyword: 'other', context: { after: 'shout' }, detail: 'Renders when the text of the @shout is empty' },
        { extension: '@acme/fake', keyword: 'bang', context: 'content' }
      ]);
    });

    it('finds the layout of the blocks the generic lexer reads, and none for the others', () => {
      expect(registry.getLayoutRule('shout')).toEqual({ parameters: 'required', branches: [{ keyword: 'other' }] });
      // Its own lexer state: the formatter cannot read it
      expect(registry.getLayoutRule('bang')).toBeUndefined();
      // A branch opens no block
      expect(registry.getLayoutRule('other')).toBeUndefined();
      expect(registry.getLayoutRule('nothing')).toBeUndefined();
    });

    it('finds what an extension gives the editor', () => {
      expect(registry.getEditor('@acme/fake')).toBe(fakeExtension.editor);
      expect(registry.getEditor('another')).toBeUndefined();
      expect(createRegistry([block()]).getEditor('a')).toBeUndefined();
    });

    it('finds the block a branch follows', () => {
      expect(registry.getBranchParent('@acme/fake', 'other')).toBe('shout');
      expect(registry.getBranchParent('@acme/fake', 'shout')).toBeUndefined();
      expect(registry.getBranchParent('another', 'other')).toBeUndefined();
    });

    it('accepts the server stage, which every node has', () => {
      expect(() => registry.assertServerStages()).not.toThrow();
    });

    it('keys the set of extensions by the extension objects', () => {
      const other = { ...fakeExtension };

      expect(registry.key).toMatch(/^@acme\/fake@1#\d+$/);
      expect(createRegistry([fakeExtension]).key).toBe(registry.key);
      expect(createRegistry([other]).key).not.toBe(registry.key);

      const mine = block();
      expect(createRegistry([fakeExtension, mine]).key).toBe(`${registry.key}|${createRegistry([mine]).key}`);
    });
  });

  describe('with a layout described by the extension', () => {
    it('gives the described layout of a block reading its own lexer states', () => {
      const layout = { parameters: 'none', branches: [{ keyword: 'tail' }] } as const;
      const registry = createRegistry([fakeExtension, block({ name: 'b', lexer: { blocks: [{ keyword: 'mine', state: 'own' }], states: { own: () => ({ state: 'text' as never }) } }, parser: { mine: () => ({}) as never }, editor: { layout: { mine: layout } } })]);

      expect(registry.getLayoutRule('mine')).toBe(layout);
    });
  });

  describe('the server stage', () => {
    it('rejects a node without a generator for the server, naming the extension and the kind', () => {
      const registry = createRegistry([block({ serverGenerator: undefined })]);

      expect(() => registry.assertServerStages()).toThrow('Extension "a" registers the node "mine" without a generator for the server: add serverGenerator.mine, or the template cannot be rendered on the server');
    });
  });

  describe('the nodes with no keyword', () => {
    it('registers a node a parser function reads', () => {
      const registry = createRegistry([block({ lexer: undefined, parser: { mine: () => ({}) as never } })]);

      expect(registry.getKeyword('mine')).toBeUndefined();
      expect(registry.getParser('a', 'mine')).toBeDefined();
    });
  });

  describe('a block of the extension of another kind than its keyword', () => {
    it('is kept by its kind, as its branches', () => {
      const registry = createRegistry([block({ lexer: { blocks: [{ keyword: 'mine', kind: 'thing', branches: [{ keyword: 'tail', kind: 'end' }] }] }, typeCheck: { thing: noop }, clientGenerator: { thing: noopGenerator }, serverGenerator: undefined })]);

      expect(registry.getKeyword('mine')).toMatchObject({ kind: 'thing' });
      expect(registry.getKeyword('tail')).toMatchObject({ kind: 'end', parent: 'thing' });
      expect(registry.getBlock('a', 'thing')?.keyword).toBe('mine');
      expect(registry.getBranchParent('a', 'end')).toBe('thing');
    });
  });

  describe('an extension that is not valid', () => {
    it.each([
      ['an empty name', block({ name: '' }), 'An extension needs a name, with no colon: the name of its package, e.g. name: \'@acme/fake\''],
      ['a name with a colon', block({ name: 'a:b' }), 'An extension needs a name, with no colon'],
      ['another version of the API', block({ apiVersion: 2 }), 'Extension "a" is written for the API 2 of the compiler, which provides the API 1: update the extension, or the compiler'],
      ['a lexer state named with a colon', block({ lexer: { states: { 'a:b': () => ({ state: 'text' as never }) } } }), 'Extension "a" names a lexer state "a:b": a state is named with no colon, e.g. states: { count }, which the lexer reaches as a:count'],
      ['a block reading a state it does not declare', block({ lexer: { blocks: [{ keyword: 'mine', state: 'missing' }] } }), 'Extension "a" reads @mine with the lexer state "missing", which it does not declare: add it to lexer.states'],
      ['a keyword that is not a word of letters', block({ lexer: { blocks: [{ keyword: 'My1' }] } }), 'Extension "a" declares the keyword "My1": a keyword is a word of lower case letters, e.g. { keyword: \'plural\' }, written @plural'],
      ['a keyword of the compiler', block({ lexer: { blocks: [{ keyword: 'if' }] } }), 'Extension "a" declares the keyword @if, which the compiler uses already: name it another way, e.g. @myif'],
      ['a block without a parser: its own state, no parser function', block({ lexer: { blocks: [{ keyword: 'mine', state: 'own' }], states: { own: () => ({ state: 'text' as never }) } } }), 'Extension "a" registers the node "mine" without a parser: declare a block of this kind in lexer.blocks, or add parser.mine'],
      ['a node without a parser, written by no block', block({ lexer: undefined }), 'Extension "a" registers the node "mine" without a parser: declare a block of this kind in lexer.blocks, or add parser.mine'],
      ['a node without a type-check', block({ typeCheck: undefined }), 'Extension "a" registers the node "mine" without a type-check: add typeCheck.mine'],
      ['a node without a generator for the browser', block({ clientGenerator: undefined }), 'Extension "a" registers the node "mine" without a generator for the browser: add clientGenerator.mine'],
      ['a runtime import of no module', block({ runtimeImports: { server: [{ module: '', names: ['_a'] }] } }), 'Extension "a" imports helpers from no module: runtimeImports takes entries as { module: \'@acme/fake/runtime\', names: [\'_shout\'] }']
    ])('is rejected with %s', (_description, extension, message) => {
      expect(() => createRegistry([extension])).toThrow(message);
    });

    it('rejects two extensions of the same name', () => {
      expect(() => createRegistry([block(), block()])).toThrow('Two extensions are named "a": a project lists each extension once');
    });

    it('rejects a keyword two extensions declare, naming both', () => {
      expect(() => createRegistry([block(), block({ name: 'b' })])).toThrow('Extension "b" declares the keyword @mine, which the extension "a" declares already: a keyword belongs to one extension');
    });
  });
});

describe('ExtensionRegistry of the attributes an extension reserves', () => {
  const element = (names: readonly string[], name = 'a'): CompilerExtension => ({ name, apiVersion: 1, element: { names, attributes: () => undefined } });

  it('finds the reserved name at the start of an attribute, alone or before a dot, in any case', () => {
    const registry = createRegistry([element(['i18n', 'tip-x']), element(['hint'], 'b')]);

    expect(registry.findReservedAttributeName('i18n')).toBe('i18n');
    expect(registry.findReservedAttributeName('I18n.title')).toBe('I18n');
    expect(registry.findReservedAttributeName('hint.a.b')).toBe('hint');
    expect(registry.findReservedAttributeName('tip-x')).toBe('tip-x');
  });

  it('finds no name for an attribute that only starts like a reserved one', () => {
    const registry = createRegistry([element(['i18n', 'tip'])]);

    expect(registry.findReservedAttributeName('i18nx')).toBeUndefined();
    expect(registry.findReservedAttributeName('x-i18n')).toBeUndefined();
    expect(registry.findReservedAttributeName('tip-x')).toBeUndefined();
    expect(registry.findReservedAttributeName('title')).toBeUndefined();
  });

  it('finds no name without an extension reserving one', () => {
    expect(createRegistry([]).findReservedAttributeName('i18n')).toBeUndefined();
    expect(createRegistry([block(), { name: 'b', apiVersion: 1, element: {} }]).findReservedAttributeName('i18n')).toBeUndefined();
  });

  it('lists the extensions giving a function to the elements, in order', () => {
    const attributes = () => undefined;
    const content = () => undefined;
    const registry = createRegistry([
      block(),
      { name: 'b', apiVersion: 1, element: { names: ['x'] } },
      { name: 'c', apiVersion: 1, element: { attributes } },
      { name: 'd', apiVersion: 1, element: { content } }
    ]);

    expect(registry.elementExtensions).toEqual([{ extension: 'c', attributes, content: undefined }, { extension: 'd', attributes: undefined, content }]);
    expect(createRegistry([]).elementExtensions).toEqual([]);
  });

  it.each([
    ['a name in capitals', element(['I18n']), 'Extension "a" reserves the attribute "I18n": a name is written with lower case letters, digits and -, starting with a letter, e.g. element: { names: [\'tip\'] }, which reserves tip and tip.title'],
    ['an empty name', element(['']), 'Extension "a" reserves the attribute ""'],
    ['a name with a dot', element(['a.b']), 'Extension "a" reserves the attribute "a.b"'],
    ['a name starting with a digit', element(['1a']), 'Extension "a" reserves the attribute "1a"'],
    ['the name class', element(['class']), 'Extension "a" reserves the attribute "class", which the compiler uses already: name it another way, e.g. myclass']
  ])('rejects %s', (_description, extension, message) => {
    expect(() => createRegistry([extension])).toThrow(message);
  });

  it('rejects a name two extensions reserve, naming both', () => {
    expect(() => createRegistry([element(['i18n']), element(['i18n'], 'b')])).toThrow('Extension "b" reserves the attribute "i18n", which the extension "a" reserves already: an attribute belongs to one extension');
  });
});

describe('ExtensionRegistry of an extension saying less', () => {
  it('lists no helper and describes no keyword for an extension giving none', () => {
    const registry = createRegistry([block()]);

    expect(registry.getRuntimeImports('client')).toEqual([]);
    expect(registry.getEditorKeywords()).toEqual([{ extension: 'a', keyword: 'mine', context: 'content' }]);
  });

  it('keeps the keywords of an extension describing only some of its own', () => {
    const registry = createRegistry([block({ editor: {} }), { name: 'b', apiVersion: 1, lexer: { blocks: [{ keyword: 'other' }] }, typeCheck: { other: noop }, clientGenerator: { other: noopGenerator }, editor: { keywords: [{ keyword: 'unknown', context: 'content' }] } }]);

    expect(registry.getEditorKeywords().map(({ extension, keyword }) => `${extension}:${keyword}`)).toEqual(['a:mine', 'b:other']);
  });
});
