import { describe, expect, it } from 'vitest';
import { BUILTIN_SIGNAL_MODULES } from '../../costants/builtin-signal-modules.constant';
import type { ASTNode } from '../../parser/types/ast.type';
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
      expect(registry.getKeyword('other')).toEqual({ extension: '@acme/fake', keyword: 'other', kind: 'other', role: 'branch', parameters: 'none', parents: ['shout'] });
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
      expect(registry.getRuntimeImports('server', new Map([['@acme/fake', new Set(['shout'])]]))).toEqual([{ module: '@acme/fake/server', names: ['_shoutUpper'] }]);
      expect(registry.getRuntimeImports('client', new Map([['other', new Set(['shout'])]]))).toEqual([]);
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

    it('finds the blocks a branch belongs to', () => {
      expect(registry.getBranchParents('@acme/fake', 'other')).toEqual(['shout']);
      expect(registry.getBranchParents('@acme/fake', 'shout')).toEqual([]);
      expect(registry.getBranchParents('another', 'other')).toEqual([]);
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
      expect(registry.getKeyword('tail')).toMatchObject({ kind: 'end', parents: ['thing'] });
      expect(registry.getBlock('a', 'thing')?.keyword).toBe('mine');
      expect(registry.getBranchParents('a', 'end')).toEqual(['thing']);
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

    it('rejects a transform that is not a function', () => {
      expect(() => createRegistry([block({ transform: 'no' as never })])).toThrow('Extension "a" gives a transform that is not a function: write transform(ast, context) { return ast; }');
    });

    it('rejects a module transform that is not a function', () => {
      expect(() => createRegistry([block({ transformModule: 'no' as never })])).toThrow('Extension "a" gives a module transform that is not a function: write transformModule(module, context) { return undefined; }');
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

describe('ExtensionRegistry of the blocks of branches', () => {
  const branches = (overrides: Partial<CompilerExtension> = {}): CompilerExtension => ({
    name: 'a',
    apiVersion: 1,
    lexer: {
      blocks: [
        { keyword: 'pick', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'first' }, { keyword: 'last', required: true }] },
        { keyword: 'choose', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'last', required: true }] },
        { keyword: 'tail', branches: [{ keyword: 'rest' }] }
      ]
    },
    typeCheck: { pick: noop, choose: noop, tail: noop },
    clientGenerator: { pick: noopGenerator, choose: noopGenerator, tail: noopGenerator },
    serverGenerator: { pick: () => undefined, choose: () => undefined, tail: () => undefined },
    ...overrides
  });

  it('registers no keyword for the @case of the compiler, and shares a branch declared alike by several blocks', () => {
    const registry = createRegistry([branches()]);

    expect(registry.getKeyword('case')).toBeUndefined();
    expect(registry.getKeyword('last')).toEqual({ extension: 'a', keyword: 'last', kind: 'last', role: 'branch', parameters: 'none', parents: ['pick', 'choose'] });
    expect(registry.getKeyword('first')).toMatchObject({ parents: ['pick'] });
    expect(registry.getBranchParents('a', 'last')).toEqual(['pick', 'choose']);
  });

  it('proposes the branches of a block of branches inside it, and the others after their block, by default', () => {
    expect(createRegistry([branches()]).getEditorKeywords()).toEqual([
      { extension: 'a', keyword: 'pick', context: 'content' },
      { extension: 'a', keyword: 'first', context: { inside: ['pick'] } },
      { extension: 'a', keyword: 'last', context: { inside: ['pick', 'choose'] } },
      { extension: 'a', keyword: 'choose', context: 'content' },
      { extension: 'a', keyword: 'tail', context: 'content' },
      { extension: 'a', keyword: 'rest', context: { after: ['tail'] } }
    ]);
  });

  it('lays a block of branches out with its body', () => {
    const registry = createRegistry([branches()]);

    expect(registry.getLayoutRule('pick')).toEqual({ parameters: 'required', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'first' }, { keyword: 'last', required: true }] });
    expect(registry.getLayoutRule('tail')).toEqual({ parameters: 'required', body: undefined, branches: [{ keyword: 'rest' }] });
  });

  it.each([
    ['a block of branches with no parameters', { lexer: { blocks: [{ keyword: 'pick', body: 'branches', parameters: 'none' }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'Extension "a" declares @pick with its branches between its braces and no parameters: a block of branches takes its parameters, e.g. { keyword: \'pick\', body: \'branches\' }'],
    ['a block of branches with optional parameters', { lexer: { blocks: [{ keyword: 'pick', body: 'branches', parameters: 'optional' }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'Extension "a" declares @pick with its branches between its braces and optional parameters'],
    ['a block of branches declaring none', { lexer: { blocks: [{ keyword: 'pick', body: 'branches' }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'Extension "a" declares @pick with its branches between its braces and no branch: declare them, e.g. { keyword: \'pick\', body: \'branches\', branches: [{ keyword: \'other\', required: true }] }'],
    ['a block of branches declaring an empty list', { lexer: { blocks: [{ keyword: 'pick', body: 'branches', branches: [] }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'with its branches between its braces and no branch'],
    ['a @case branch of a block with a content', { lexer: { blocks: [{ keyword: 'pick', branches: [{ keyword: 'case', parameters: 'required' }] }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'Extension "a" declares the keyword @case, which the compiler uses already: name it another way, e.g. @mycase'],
    ['a branch shared with other parameters', { lexer: { blocks: [{ keyword: 'pick', branches: [{ keyword: 'last' }] }, { keyword: 'choose', branches: [{ keyword: 'last', parameters: 'required' }] }] }, typeCheck: { pick: noop, choose: noop }, clientGenerator: { pick: noopGenerator, choose: noopGenerator } }, 'Extension "a" declares the keyword @last, which the extension "a" declares already'],
    ['a branch shared by a block twice', { lexer: { blocks: [{ keyword: 'pick', branches: [{ keyword: 'last' }, { keyword: 'last' }] }] }, typeCheck: { pick: noop }, clientGenerator: { pick: noopGenerator } }, 'Extension "a" declares the keyword @last, which the extension "a" declares already'],
    ['a branch that is the keyword of a block', { lexer: { blocks: [{ keyword: 'pick', branches: [{ keyword: 'choose' }] }, { keyword: 'choose' }] }, typeCheck: { pick: noop, choose: noop }, clientGenerator: { pick: noopGenerator, choose: noopGenerator } }, 'Extension "a" declares the keyword @choose, which the extension "a" declares already']
  ])('rejects %s', (_description, overrides, message) => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 1, ...overrides } as CompilerExtension])).toThrow(message);
  });
});

describe('ExtensionRegistry of the transforms', () => {
  it('lists the transforms of the extensions that give one, in the order they are given, with their names', () => {
    const first = (ast: ASTNode[]) => ast;
    const second = (ast: ASTNode[]) => ast;
    const registry = createRegistry([{ name: 'a', apiVersion: 1, transform: first }, { name: 'idle', apiVersion: 1 }, { name: 'b', apiVersion: 1, transform: second }]);

    expect(registry.transforms).toEqual([{ extension: 'a', transform: first }, { extension: 'b', transform: second }]);
    expect(createRegistry([]).transforms).toEqual([]);
  });
});

describe('ExtensionRegistry of the module transforms', () => {
  it('lists the module transforms of the extensions that give one, in the order they are given, with their names', () => {
    const first = () => undefined;
    const second = () => undefined;
    const registry = createRegistry([{ name: 'a', apiVersion: 1, transformModule: first }, { name: 'idle', apiVersion: 1 }, { name: 'b', apiVersion: 1, transformModule: second }]);

    expect(registry.moduleTransforms).toEqual([{ extension: 'a', transformModule: first }, { extension: 'b', transformModule: second }]);
    expect(createRegistry([]).moduleTransforms).toEqual([]);
  });
});

describe('ExtensionRegistry of the signals', () => {
  it('adds the exports of the packages to the ones of the core, the ones of several declarations of a module together', () => {
    const registry = createRegistry([
      { name: 'a', apiVersion: 1, signalModules: [{ module: '@acme/store', functions: ['store'] }, { module: '@xaendar/core/signals', types: ['Mine'] }] },
      { name: 'idle', apiVersion: 1 },
      { name: 'b', apiVersion: 1, signalModules: [{ module: '@acme/store', types: ['Store'] }] }
    ]);

    expect(registry.signalModules.get('@acme/store')).toEqual(new Set(['store', 'Store']));
    expect(registry.signalModules.get('@xaendar/core/signals')).toEqual(new Set([...BUILTIN_SIGNAL_MODULES.get('@xaendar/core/signals')!, 'Mine']));
    expect(createRegistry([]).signalModules).toBe(BUILTIN_SIGNAL_MODULES);
    expect(BUILTIN_SIGNAL_MODULES.has('@acme/store')).toBe(false);
  });

  it.each([
    ['what is not a list', { module: 'x' }, 'Extension "a" gives signalModules that is not a list: write signalModules: [{ module: \'@acme/store\', functions: [\'store\'] }]'],
    ['no module', [{ functions: ['store'] }], 'Extension "a" declares signals of no module'],
    ['an empty module', [{ module: '', functions: ['store'] }], 'Extension "a" declares signals of no module'],
    ['no name', [{ module: '@acme/store' }], 'The signals extension "a" declares of @acme/store name nothing']
  ])('rejects %s', (_description, signalModules, message) => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 1, signalModules } as unknown as CompilerExtension])).toThrow(message);
  });
});

describe('ExtensionRegistry of the directives', () => {
  const link = { module: '@acme/links', name: 'LinkDirective', check: noop };

  it('finds what each extension knows of a directive by the name of its class', () => {
    const other = { module: '@acme/other', name: 'LinkDirective', editor: { hover: () => undefined } };
    const registry = createRegistry([{ name: 'a', apiVersion: 1, directives: [link, other] }, { name: 'idle', apiVersion: 1 }, { name: 'b', apiVersion: 1, directives: [link] }]);

    expect([...registry.directives]).toEqual([['LinkDirective', [{ extension: 'a', directive: link }, { extension: 'a', directive: other }, { extension: 'b', directive: link }]]]);
    expect(createRegistry([]).directives.size).toBe(0);
  });

  it.each([
    ['what is not a list', link, 'Extension "a" gives directives that is not a list: write directives: [{ module: \'@acme/links\', name: \'LinkDirective\''],
    ['a directive without a module', [{ ...link, module: '' }], 'Extension "a" describes a directive without the module and the name of its class'],
    ['a directive whose module is no text', [{ ...link, module: 1 }], 'without the module and the name of its class'],
    ['a directive without a name', [{ ...link, name: '' }], 'without the module and the name of its class'],
    ['a directive whose name is no text', [{ ...link, name: undefined }], 'without the module and the name of its class'],
    ['a directive it knows nothing of', [{ ...link, check: undefined }], 'Extension "a" describes the directive LinkDirective of @acme/links with nothing'],
    ['a check that is not a function', [{ ...link, check: true }], 'Extension "a" describes the directive LinkDirective of @acme/links with a check that is not a function'],
    ['a directive described twice', [link, link], 'Extension "a" describes the directive LinkDirective of @acme/links twice']
  ])('rejects %s', (_description, directives, message) => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 1, directives } as unknown as CompilerExtension])).toThrow(message);
  });
});

describe('ExtensionRegistry of the checks of the modules', () => {
  it('lists the checks of the extensions that give one, with the modules they care about', () => {
    const registry = createRegistry([{ name: 'a', apiVersion: 1, checkModule: noop }, { name: 'idle', apiVersion: 1 }, { name: 'b', apiVersion: 1, checkModule: noop, checkModuleImports: ['@acme/links'] }]);

    expect(registry.moduleChecks).toEqual([{ extension: 'a', checkModule: noop, imports: undefined }, { extension: 'b', checkModule: noop, imports: ['@acme/links'] }]);
    expect(createRegistry([]).moduleChecks).toEqual([]);
  });

  it.each([
    ['a check that is not a function', { checkModule: true }, 'Extension "a" gives a module check that is not a function'],
    ['the modules without a check', { checkModuleImports: ['@acme/links'] }, 'Extension "a" gives a module check that is not a function'],
    ['modules that are not a list', { checkModule: noop, checkModuleImports: '@acme/links' }, 'Extension "a" gives checkModuleImports that is not a list of modules: write checkModuleImports: [\'@acme/links\']'],
    ['no module', { checkModule: noop, checkModuleImports: [] }, 'gives checkModuleImports that is not a list of modules'],
    ['a module that is no text', { checkModule: noop, checkModuleImports: [1] }, 'gives checkModuleImports that is not a list of modules'],
    ['an empty module', { checkModule: noop, checkModuleImports: [''] }, 'gives checkModuleImports that is not a list of modules']
  ])('rejects %s', (_description, overrides, message) => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 1, ...overrides } as unknown as CompilerExtension])).toThrow(message);
  });
});
