import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../../../core/i18n/lang.utils';
import { PAGES } from '../../../core/routes/routes';
import type { ApiMember, ApiPackageName, ApiPackageTexts, ApiSymbol } from './api.data';
import { API, findApiSymbol, packageFile, searchSymbols, symbolPath } from './api.data';

/**
 * The entry point of each documented package, relative to the root of the repository.
 */
const ENTRY_POINTS: Readonly<Record<ApiPackageName, string>> = {
  '@xaendar/core': 'packages/core/src/public-api.ts',
  '@xaendar/reactivity': 'packages/reactivity/src/public-api.ts',
  '@xaendar/core/polyfills': 'packages/core/src/polyfills/index.ts',
  '@xaendar/core/testing': 'packages/core/src/testing/index.ts',
  '@xaendar/signals': 'packages/signals/src/public-api.ts',
  '@xaendar/di': 'packages/di/src/public-api.ts',
  '@xaendar/router': 'packages/router/src/public-api.ts',
  '@xaendar/router/testing': 'packages/router/src/testing/index.ts',
  '@xaendar/router/compiler': 'packages/router/src/compiler/index.ts',
  '@xaendar/router-directives': 'packages/router-directives/src/public-api.ts',
  '@xaendar/http': 'packages/http/src/public-api.ts',
  '@xaendar/i18n': 'packages/i18n/src/public-api.ts',
  '@xaendar/i18n/compiler': 'packages/i18n/src/compiler/index.ts',
  '@xaendar/build-tools': 'packages/build-tools/src/public-api.ts',
  '@xaendar/ssr': 'packages/ssr/src/public-api.ts',
  '@xaendar/ssr/dom': 'packages/ssr/src/dom/index.ts',
  '@xaendar/ssr/testing': 'packages/ssr/src/testing/index.ts',
  '@xaendar/common': 'packages/common/src/public-api.ts',
  '@xaendar/common/node': 'packages/common/src/node/index.ts',
  '@xaendar/types': 'packages/types/src/public-api.ts'
};

/**
 * The exports used only by the compiled templates that are not prefixed with `_`: left out of the reference.
 */
const INTERNAL_EXPORTS: ReadonlySet<string> = new Set([
  'RenderFunction',
  'RenderDefinition',
  'RenderConditionalBinding',
  'RenderElementConditionalBinding',
  'RenderElementStructuralDirectiveConditionalBinding',
  'RenderElementAttribute',
  'RenderElementAttributeTemplateValue',
  'RenderElementStructuralDirective',
  'default'
]);

/**
 * The types whose signature is not the one of the sources, by package: it writes out what a type no package exports
 * stands for, or leaves out what only TypeScript or the CLI needs (a `never` telling the shapes of a union apart, the
 * key of a brand). Each one with the names of the members its signature leaves out on purpose: the `length` and the `name`
 * of a signal, there only to be an error, the members of the feature of a router, which an application never reads, and what
 * `buildLibrary` and `xd build` alone give the plugin.
 */
const REWRITTEN_TYPES: Readonly<Partial<Record<ApiPackageName, Readonly<Record<string, readonly string[]>>>>> = {
  '@xaendar/core': {
    WebComponentSsrOptions: [],
    CreateComponentOptions: [],
    CreateComponentOptionsWithOptionalTarget: [],
    ElementEventMap: [],
    ElementProperties: [],
    InputSignal: [],
    QuerySignal: []
  },
  '@xaendar/reactivity': {
    Signal: ['length', 'name'],
    ReadonlySignal: ['length', 'name'],
    Computed: ['length', 'name'],
    ReadonlyResource: [],
    WatchedValues: [],
    ObservedValue: [],
    EventName: [],
    EventOf: []
  },
  '@xaendar/core/testing': { FixtureInputs: [], FixtureOptions: [] },
  '@xaendar/di': { Token: [], InitializerProvider: [], ValueProvider: [], ClassProvider: [], FactoryProvider: [], ExistingProvider: [], ProvidersOf: [], InjectorProvidersOf: [] },
  '@xaendar/router': {
    RouteTarget: [],
    ActiveTarget: [],
    ProposedTarget: [],
    RoutePattern: [],
    RouteParams: [],
    ViewRoute: [],
    RedirectRoute: [],
    RedirectCommand: [],
    ExternalRedirect: [],
    RouterFeature: ['extend', 'options', 'order'],
    RouteHeaders: [],
    QueryParam: ['length', 'name']
  },
  '@xaendar/build-tools': { XaendarPluginOptions: ['library', 'moduleChecks'], I18nRuntimeOptions: [] },
  '@xaendar/ssr': { RenderInputs: [] }
};

/**
 * Finds the root of the repository, walking up from the working directory.
 *
 * @returns The absolute path of the root.
 * @throws When no ancestor contains the packages.
 */
function findRepositoryRoot(): string {
  let directory = ts.sys.getCurrentDirectory();
  while (!ts.sys.fileExists(`${directory}/${ENTRY_POINTS['@xaendar/core']}`)) {
    const parent = ts.sys.resolvePath(`${directory}/..`);
    if (parent === directory) {
      throw new Error('Unable to find the root of the repository');
    }
    directory = parent;
  }
  return directory;
}

/**
 * The root of the repository.
 */
const ROOT = findRepositoryRoot();

/**
 * The program of all the entry points, without the libraries of TypeScript: the names of the exports need none.
 */
const PROGRAM = ts.createProgram(Object.values(ENTRY_POINTS).map(entry => `${ROOT}/${entry}`), {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  noEmit: true,
  noLib: true,
  types: []
});

/**
 * What reads its symbols. Created while the file loads, as the program, since that has no time limit, unlike a test: on a
 * busy machine it takes seconds.
 */
const CHECKER = PROGRAM.getTypeChecker();

/**
 * Lists what a package exports, following its re-exports.
 *
 * @param name - The name of the package.
 * @returns The exported symbols.
 */
function exportsOf(name: ApiPackageName): ts.Symbol[] {
  const sourceFile = PROGRAM.getSourceFile(`${ROOT}/${ENTRY_POINTS[name]}`);
  const symbol = sourceFile && CHECKER.getSymbolAtLocation(sourceFile);
  return symbol ? CHECKER.getExportsOfModule(symbol) : [];
}

/**
 * The declaration of a type: an alias or an interface.
 */
type TypeDeclaration = ts.TypeAliasDeclaration | ts.InterfaceDeclaration;

/**
 * Tells whether a node declares a type.
 *
 * @param node - The node.
 * @returns `true` for an alias and for an interface.
 */
function isTypeDeclaration(node: ts.Node): node is TypeDeclaration {
  return ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node);
}

/**
 * Finds the declaration of a type a package exports.
 *
 * @param name - The name of the package.
 * @param type - The name of the type.
 * @returns The declaration, `undefined` when it declares no type.
 */
function typeOf(name: ApiPackageName, type: string): TypeDeclaration | undefined {
  const symbol = exportsOf(name).find(exported => exported.getName() === type);
  const declared = symbol && symbol.flags & ts.SymbolFlags.Alias ? CHECKER.getAliasedSymbol(symbol) : symbol;
  return declared?.declarations?.find(isTypeDeclaration);
}

/**
 * Prints the declaration of a type without what does not change its meaning: `export`, the comments, the line breaks, the
 * separator after the last member of an object type, and the name `NoArgsVoidFunction`, which the reference writes as the
 * function it is.
 *
 * @param declaration - The declaration, in a source file.
 * @returns The declaration, on one line.
 */
function printType(declaration: TypeDeclaration): string {
  return ts.createPrinter({ removeComments: true })
    .printNode(ts.EmitHint.Unspecified, declaration, declaration.getSourceFile())
    .replace(/^export /, '')
    .replace(/\s+/g, ' ')
    .replace(/[;,](?= \})/g, '')
    .replaceAll('NoArgsVoidFunction', '() => void');
}

/**
 * Parses the signature of a type of the reference.
 *
 * @param signature - The signature.
 * @returns The declaration it writes.
 */
function parseType(signature: string): TypeDeclaration {
  return ts.createSourceFile('signature.ts', signature, ts.ScriptTarget.ESNext, true).statements.find(isTypeDeclaration)!;
}

/**
 * Finds the declaration of the type a reference names, one the sources declare without exporting it included.
 *
 * @param name - The name of the package, whose exports the signatures of the reference name.
 * @param reference - The reference, in the sources or in a signature.
 * @returns The declaration, `undefined` for a type of the DOM or of TypeScript, and for a type parameter.
 */
function referredType(name: ApiPackageName, { typeName }: ts.TypeReferenceNode): TypeDeclaration | undefined {
  const symbol = CHECKER.getSymbolAtLocation(typeName);
  const declared = symbol && symbol.flags & ts.SymbolFlags.Alias ? CHECKER.getAliasedSymbol(symbol) : symbol;
  return declared?.declarations?.find(isTypeDeclaration) ?? typeOf(name, typeName.getText());
}

/**
 * Collects the names of the members of an object type, the ones of the types it joins or refers to included. Neither the
 * ones a mapped or a conditional type computes, nor the ones no value has: `never` or `undefined`, which tell the shapes
 * of a union apart.
 *
 * @param name - The name of the package.
 * @param node - The type, in the sources or in a signature.
 * @returns The names.
 */
function memberNames(name: ApiPackageName, node: ts.Node | undefined): ReadonlySet<string> {
  if (!node) {
    return new Set();
  }
  if (ts.isTypeLiteralNode(node) || ts.isInterfaceDeclaration(node)) {
    return new Set(node.members.filter(isGivenMember).map(member => member.name!.getText()));
  }
  if (ts.isTypeAliasDeclaration(node) || ts.isParenthesizedTypeNode(node)) {
    return memberNames(name, node.type);
  }
  if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) {
    return new Set(node.types.flatMap(type => [...memberNames(name, type)]));
  }
  if (!ts.isTypeReferenceNode(node)) {
    return new Set();
  }
  if (node.typeName.getText() === 'Omit') {
    const omitted = node.typeArguments![1].getText();
    return new Set([...memberNames(name, node.typeArguments![0])].filter(member => !omitted.includes(`'${member}'`)));
  }
  return memberNames(name, referredType(name, node));
}

/**
 * Tells whether a member of an object type has a name and can have a value.
 *
 * @param member - The member.
 * @returns `false` for a call signature, for the key of a brand, and for a member that is `never` or `undefined`.
 */
function isGivenMember(member: ts.TypeElement): boolean {
  return !!member.name && !ts.isComputedPropertyName(member.name)
    && !(ts.isPropertySignature(member) && /^(never|undefined)$/.test(member.type?.getText() ?? ''));
}

/**
 * Reads the texts of a package in a language.
 *
 * @param lang - The language.
 * @param name - The name of the package.
 * @returns The texts of its symbols.
 */
function textsOf(lang: string, name: ApiPackageName): ApiPackageTexts {
  return JSON.parse(ts.sys.readFile(`${ROOT}/src/docs/src/i18n/api/${lang}/${packageFile(name)}.json`) ?? '{}');
}

/**
 * Lists the snippets read from `src/snippets` on the page of a symbol: the others are source files, imported.
 *
 * @param symbol - The symbol.
 * @returns The paths of the snippets of its members and of its usage notes.
 */
function snippetsOf({ members, usage }: ApiSymbol): string[] {
  const snippets: string[] = [];
  if (members?.length) {
    for (let i = 0; i < members.length; i++) {
      addPaths(snippets, members[i].snippets);
    }
  }
  if (usage?.length) {
    for (let i = 0; i < usage.length; i++) {
      addPaths(snippets, usage[i].snippets);
    }
  }
  return snippets;
}

/**
 * Adds the paths among the snippets of a member or of a usage note.
 *
 * @param paths - The paths collected.
 * @param snippets - The snippets of the member or of the note.
 */
function addPaths(paths: string[], snippets: ApiMember['snippets']): void {
  if (snippets?.length) {
    for (let i = 0; i < snippets.length; i++) {
      const snippet = snippets[i];
      if (typeof snippet === 'string') {
        paths.push(snippet);
      }
    }
  }
}

describe.each(API.map(apiPackage => [apiPackage.name, apiPackage] as const))('API reference of %s', (name, apiPackage) => {
  it('documents every export, and nothing else', () => {
    const exported = exportsOf(name).map(symbol => symbol.getName()).filter(exportName => !exportName.startsWith('_') && !INTERNAL_EXPORTS.has(exportName));
    const documented = apiPackage.symbols.filter(symbol => symbol.kind !== 'global').map(symbol => symbol.name);

    expect(exported.length).toBeGreaterThan(0);
    expect(documented.sort()).toEqual(exported.sort());
  });

  it('writes every type as the sources declare it, but the ones listed as rewritten', () => {
    const rewritten = apiPackage.symbols.filter(symbol => symbol.kind === 'type').filter(({ name: type, signature }) => {
      const source = typeOf(name, type);
      expect(source, type).toBeDefined();
      return printType(parseType(signature)) !== printType(source!);
    });

    expect(rewritten.map(symbol => symbol.name).sort()).toEqual(Object.keys(REWRITTEN_TYPES[name] ?? {}).sort());
  });

  it('writes every member of the types it rewrites, but the ones left out on purpose', () => {
    for (const [type, leftOut] of Object.entries(REWRITTEN_TYPES[name] ?? {})) {
      const { signature } = apiPackage.symbols.find(symbol => symbol.kind === 'type' && symbol.name === type)!;
      const documented = memberNames(name, parseType(signature));
      expect([...documented, ...leftOut].sort(), type).toEqual([...memberNames(name, typeOf(name, type))].sort());
    }
  });

  it('names the symbols and the members of a symbol once', () => {
    const names = apiPackage.symbols.map(symbol => symbol.name);
    expect(new Set(names).size).toBe(names.length);
    for (let i = 0; i < apiPackage.symbols.length; i++) {
      const members = apiPackage.symbols[i].members?.map(member => member.name);
      expect(new Set(members).size, apiPackage.symbols[i].name).toBe(members?.length ?? 0);
    }
  });

  it.each(LANGS)('describes every symbol, member and usage note in %s, and nothing else', lang => {
    const texts = textsOf(lang, name);
    expect(Object.keys(texts).sort()).toEqual(apiPackage.symbols.map(symbol => symbol.name).sort());
    for (let i = 0; i < apiPackage.symbols.length; i++) {
      const symbol = apiPackage.symbols[i];
      const { summary, description, members, usage } = texts[symbol.name];
      expect(summary.trim(), symbol.name).not.toBe('');
      expect(description.trim(), symbol.name).not.toBe('');
      expect(members && Object.keys(members).sort(), symbol.name).toEqual(symbol.members?.map(member => member.name).sort());
      expect(usage && Object.keys(usage).sort(), symbol.name).toEqual(symbol.usage?.map(note => note.key).sort());
      if (members) {
        for (const [member, text] of Object.entries(members)) {
          expect(text.trim(), `${symbol.name}.${member}`).not.toBe('');
        }
      }
      if (usage) {
        for (const [key, note] of Object.entries(usage)) {
          expect(note.title.trim(), `${symbol.name} ${key}`).not.toBe('');
          expect(note.body.trim(), `${symbol.name} ${key}`).not.toBe('');
        }
      }
    }
  });

  it('shows only existing snippets and links only existing guides', () => {
    for (let i = 0; i < apiPackage.symbols.length; i++) {
      const symbol = apiPackage.symbols[i];
      const snippets = snippetsOf(symbol);
      for (let j = 0; j < snippets.length; j++) {
        expect(ts.sys.fileExists(`${ROOT}/src/docs/src/snippets/${snippets[j]}`), snippets[j]).toBe(true);
      }
      const guides = symbol.guides;
      if (guides?.length) {
        for (let j = 0; j < guides.length; j++) {
          expect(PAGES.some(page => page.path === guides[j]), guides[j]).toBe(true);
        }
      }
    }
  });

  it.each(LANGS)('links only existing pages of the reference from the texts in %s, in that language', lang => {
    const paths = new Set(API.flatMap(other => other.symbols.map(symbol => symbolPath(other.name, symbol.name))));
    const links = JSON.stringify(textsOf(lang, name)).matchAll(/href=\\"\/(\w+)\/(reference\/api\/[^"\\#?]+)/g);
    for (const [link, linkLang, path] of links) {
      expect(linkLang, link).toBe(lang);
      expect(paths.has(path), link).toBe(true);
    }
  });
});

describe('type parameters of @xaendar/types', () => {
  const { symbols } = API.find(apiPackage => apiPackage.name === '@xaendar/types')!;

  it.each(symbols.filter(symbol => symbol.members))('are described for $name', ({ name, members }) => {
    expect(members?.map(member => member.signature)).toEqual(typeOf('@xaendar/types', name)?.typeParameters?.map(parameter => parameter.getText()));
  });
});

describe('links to the API reference', () => {
  const paths = new Set(API.flatMap(apiPackage => apiPackage.symbols.map(symbol => symbolPath(apiPackage.name, symbol.name))));

  it.each(LANGS)('point from the messages in %s to existing symbols, in that language', lang => {
    const links = [...(ts.sys.readFile(`${ROOT}/src/docs/src/i18n/${lang}.json`) ?? '').matchAll(/href=\\"\/(\w+)\/(reference\/api\/[^"\\#?]+)/g)];
    expect(links.length).toBeGreaterThan(0);
    for (const [link, linkLang, path] of links) {
      expect(linkLang, link).toBe(lang);
      expect(paths.has(path), link).toBe(true);
    }
  });

  it('point from the templates of the pages to existing symbols', () => {
    const templates = ts.sys.readDirectory(`${ROOT}/src/docs/src/pages`, ['.html']);
    let count = 0;
    for (let i = 0; i < templates.length; i++) {
      const links = (ts.sys.readFile(templates[i]) ?? '').matchAll(/router\.href\('(reference\/api\/[^']+)'\)/g);
      for (const [, path] of links) {
        count++;
        expect(paths.has(path), `${templates[i]}: ${path}`).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(0);
  });
});

describe('symbolPath', () => {
  it('follows the import path of the package', () => {
    expect(symbolPath('@xaendar/core', 'WebComponent')).toBe('reference/api/core/WebComponent');
    expect(symbolPath('@xaendar/core/testing', 'createFixture')).toBe('reference/api/core/testing/createFixture');
  });
});

describe('packageFile', () => {
  it('drops the scope and replaces the slashes', () => {
    expect(packageFile('@xaendar/build-tools')).toBe('build-tools');
    expect(packageFile('@xaendar/core/testing')).toBe('core-testing');
  });
});

describe('searchSymbols', () => {
  it('returns nothing for a blank query', () => {
    expect(searchSymbols('  ')).toEqual([]);
  });

  it('ranks the exact name first, then the names starting with the query, shorter first', () => {
    const names = searchSymbols('signal', 60).map(entry => entry.symbol.name);
    expect(names.slice(0, 2).sort()).toEqual(['Signal', 'signal']);
    expect(names.indexOf('SignalEqual')).toBeLessThan(names.indexOf('InputSignal'));
  });

  it('matches every word, in the name or in the package', () => {
    const entries = searchSymbols('query xaendar/core', 20);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every(entry => entry.apiPackage.name === '@xaendar/core' && /query/i.test(entry.symbol.name))).toBe(true);
  });

  it('limits the results', () => {
    expect(searchSymbols('e', 3)).toHaveLength(3);
  });
});

describe('findApiSymbol', () => {
  it('finds a symbol by the path of its page', () => {
    const entry = findApiSymbol('reference/api/core/WebComponent');
    expect(entry?.apiPackage.name).toBe('@xaendar/core');
    expect(entry?.symbol.name).toBe('WebComponent');
  });

  it('returns undefined for unknown symbols and packages', () => {
    expect(findApiSymbol('reference/api/core/Nope')).toBeUndefined();
    expect(findApiSymbol('reference/api/nope/WebComponent')).toBeUndefined();
    expect(findApiSymbol('reference/api')).toBeUndefined();
  });
});
