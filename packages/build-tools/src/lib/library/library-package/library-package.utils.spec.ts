import { createRegistry, type ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createProgram, ModuleKind, ModuleResolutionKind, type Program } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { createLibraryManifest, createLibraryPackageJson, findUndeclaredTypePackages } from './library-package.utils';

/**
 * Temporary directory holding the sources of the fixture library.
 */
let root: string;

/**
 * The program of the fixture library: a card exporting its class and a type, a tile exporting its class only.
 */
let program: Program;

/**
 * The program of the fixture library reaching its modules, a file outside of it and a library of the workspace through
 * aliases, and its card through its name.
 */
let aliased: Program;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-package-'))));
  const files: Record<string, string> = {
    'src/card.ts': 'export type Size = \'small\' | \'large\';\nexport class Card {}\n',
    'src/tile.tsx': 'type Hidden = number;\nexport class Tile {}\n',
    'src/types/theme.d.ts': 'export type Theme = \'dark\';\n',
    'shared/kind.ts': 'export type Kind = \'a\';\n',
    'deps/ui/public-api.d.ts': 'export type Badge = string;\n',
    'node_modules/@acme/icons/package.json': JSON.stringify({ name: '@acme/icons', types: 'index.d.ts' }),
    'node_modules/@acme/icons/index.d.ts': 'export type Icon = string;\n'
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, content);
  }

  program = createProgram([`${root}/src/card.ts`, `${root}/src/tile.tsx`], { jsx: 4 });
  aliased = createProgram([`${root}/src/card.ts`, `${root}/src/tile.tsx`, `${root}/src/types/theme.d.ts`], {
    jsx: 4,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    baseUrl: root,
    paths: { '@ui/*': ['src/*'], '@acme/ui': ['src/card.ts'], '@shared/*': ['shared/*'], '@acme/deps': ['deps/ui/public-api.d.ts'] }
  });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * A component of the fixture library, with an input of the given type.
 */
const component = (className: string, type: string) => ({
  type: 'component',
  className,
  selector: `ui-${className.toLowerCase()}`,
  modulePath: `${root}/src/${className.toLowerCase()}.ts`,
  properties: new Map([['size', { name: 'size', type, required: false, exposed: false }]]),
  events: new Map([['picked', { type: `import('${root}/src/card').Card['picked']` }]])
}) as unknown as ComponentOrDirectiveMetadata;

/**
 * What the build reads of the sources of the fixture library, with the given declarations.
 */
const analysisOf = (declarations: Array<[string, ComponentOrDirectiveMetadata]>, ssr = false, entrySideEffects = false): LibraryAnalysis => ({
  base: `${root}/src`,
  entry: 'public-api',
  entries: {},
  secondaryEntries: {},
  reExports: [],
  modules: new Map([[`${root}/src/card.ts`, 'card'], [`${root}/src/tile.tsx`, 'tile']]),
  exports: { '.': { Card: 'card#Card' }, './card': { Card: 'card#Card' } },
  declarations: new Map(declarations),
  selectors: ssr ? ['ui-card'] : ['ui-card', 'ui-tile'],
  entrySideEffects
});

/**
 * The library of the fixture, rendering on the server: the manifest reads only its name and its flag.
 */
const LIBRARY = { name: '@acme/ui', root: '/lib', entry: '/lib/src/public-api.ts', ssr: true, customElements: [] };

describe('createLibraryManifest()', () => {
  it('describes the exported components and directives, the modules of the library relative to the root of the package', () => {
    const analysis = analysisOf([['card#Card', component('Card', `import('${root}/src/card').Size | import('@acme/icons').Icon`)]]);

    expect(createLibraryManifest({ version: '1.4.0' }, analysis, program, LIBRARY, '1.2.0')).toEqual({
      schemaVersion: 2,
      name: '@acme/ui',
      version: '1.4.0',
      xaendar: '1.2.0',
      ssr: true,
      exports: analysis.exports,
      declarations: {
        'card#Card': {
          type: 'component',
          className: 'Card',
          selector: 'ui-card',
          module: './card',
          types: './card.d.ts',
          inputs: [{ name: 'size', type: 'import(\'./card\').Size | import(\'@acme/icons\').Icon' }],
          events: [{ name: 'picked', type: 'import(\'./card\').Card[\'picked\']' }],
          parts: { names: [] }
        }
      },
      selectors: ['ui-card', 'ui-tile']
    });
    expect(createLibraryManifest({}, analysisOf([]), program, LIBRARY, '1.2.0').version).toBe('0.0.0');
    const plain = createLibraryManifest({}, analysisOf([['card#Card', component('Card', 'boolean')]]), program, LIBRARY, '1.2.0');
    expect(plain.declarations['card#Card'].inputs).toEqual([{ name: 'size', type: 'boolean' }]);
  });

  it('reads the parts of a template written with a compiler extension through its registry', () => {
    writeFileSync(`${root}/src/card.html`, '@shout (name()) { <header part="header"></header> } @other { <p part="other"></p> }');
    const card = { ...component('Card', 'boolean'), templateUrl: './card.html' } as ComponentOrDirectiveMetadata;

    expect(createLibraryManifest({}, analysisOf([['card#Card', card]]), program, LIBRARY, '1.2.0', createRegistry([fakeExtension])).declarations['card#Card'].parts).toEqual({ names: ['header', 'other'] });
  });

  it('describes the parts the template of a component exposes, read from its file', () => {
    writeFileSync(`${root}/src/card.html`, '<header part="header"></header><button part.selected="{on}"></button><p part="{kind}"></p>');
    const card = { ...component('Card', 'boolean'), templateUrl: './card.html' } as ComponentOrDirectiveMetadata;

    expect(createLibraryManifest({}, analysisOf([['card#Card', card]]), program, LIBRARY, '1.2.0').declarations['card#Card'].parts).toEqual({ names: ['header', 'selected'], open: true });
    expect(createLibraryManifest({}, analysisOf([['card#Card', { ...card, templateUrl: './missing.html' } as ComponentOrDirectiveMetadata]]), program, LIBRARY, '1.2.0').declarations['card#Card']).not.toHaveProperty('parts');
  });

  it('names a .mts module of the library, which the compiler gives the extension of its JavaScript, as its package does', () => {
    writeFileSync(`${root}/src/theme.mts`, 'export type Theme = string;');
    const withTheme = createProgram([`${root}/src/card.ts`, `${root}/src/theme.mts`], {});

    expect(createLibraryManifest({}, analysisOf([['card#Card', component('Card', `import('${root}/src/theme.mjs').Theme`)]]), withTheme, LIBRARY, '1.2.0').declarations['card#Card'].inputs).toEqual([
      { name: 'size', type: 'import(\'./theme\').Theme' }
    ]);
  });

  it('throws on a type reading a name its module does not export, or a file outside of the library', () => {
    const analysis = analysisOf([
      ['tile#Tile', component('Tile', `import('${root}/src/tile').Hidden`)],
      ['card#Card', component('Card', 'import(\'/elsewhere/types\').Kind | import(\'C:/elsewhere/types\').Kind')]
    ]);

    expect(() => createLibraryManifest({}, analysis, program, LIBRARY, '1.2.0')).toThrow([
      `tile#Tile: the type of one of its bindings reads Hidden from ${root}/src/tile, which a module of the library must export for the applications to read it.`,
      'card#Card: the type of one of its bindings reads Kind from /elsewhere/types, which a module of the library must export for the applications to read it.',
      'card#Card: the type of one of its bindings reads Kind from C:/elsewhere/types, which a module of the library must export for the applications to read it.'
    ].join('\n'));
  });

  it('throws on a module of the library the program does not hold', () => {
    const analysis = analysisOf([['card#Card', component('Card', `import('${root}/src/missing').Kind`)]]);

    expect(() => createLibraryManifest({}, analysis, program, LIBRARY, '1.2.0')).toThrow(`reads Kind from ${root}/src/missing`);
  });

  it('writes the modules of the library a type reaches through an alias, or through the name of the library, relative to the package, keeping the packages', () => {
    const type = [
      'import(\'@ui/card\').Size',
      'import(\'@acme/ui\').Card',
      'import(\'@ui/types/theme\').Theme',
      'import(\'@acme/icons\').Icon',
      'import(\'@acme/deps\').Badge',
      'import(\'@acme/missing\').Gone'
    ].join(' | ');
    const manifest = createLibraryManifest({}, analysisOf([['card#Card', component('Card', type)]]), aliased, LIBRARY, '1.2.0');

    expect(manifest.declarations['card#Card'].inputs).toEqual([{
      name: 'size',
      type: 'import(\'./card\').Size | import(\'./card\').Card | import(\'./types/theme\').Theme | import(\'@acme/icons\').Icon | import(\'@acme/deps\').Badge | import(\'@acme/missing\').Gone'
    }]);
  });

  it('names a component or a directive of another compiled library by the path its package exports it from, not a file of any other package', () => {
    for (const [name, xaendar] of [['kit', { manifest: './xaendar-manifest.json' }], ['plain', { signals: ['./signals'] }]] as const) {
      mkdirSync(`${root}/packages/${name}/tip`, { recursive: true });
      writeFileSync(`${root}/packages/${name}/package.json`, JSON.stringify({ name: `@acme/${name}`, xaendar }));
    }

    const typeOf = (name: string) => `ReturnType<import('${root}/packages/${name}/tip/tip.directive').Tip['text']>`;

    expect(createLibraryManifest({}, analysisOf([['card#Card', component('Card', typeOf('kit'))]]), program, LIBRARY, '1.2.0').declarations['card#Card'].inputs).toEqual([
      { name: 'size', type: 'ReturnType<import(\'@acme/kit/tip/tip.directive\').Tip[\'text\']>' }
    ]);
    expect(() => createLibraryManifest({}, analysisOf([['card#Card', component('Card', typeOf('plain'))]]), program, LIBRARY, '1.2.0')).toThrow(`reads Tip from ${root}/packages/plain/tip/tip.directive`);
  });

  it('throws on a type reaching through an alias a name its module does not export, or a source file outside of the library', () => {
    const analysis = analysisOf([['tile#Tile', component('Tile', 'import(\'@ui/tile\').Hidden | import(\'@shared/kind\').Kind')]]);

    expect(() => createLibraryManifest({}, analysis, aliased, LIBRARY, '1.2.0')).toThrow([
      `tile#Tile: the type of one of its bindings reads Hidden from ${root}/src/tile, which a module of the library must export for the applications to read it.`,
      `tile#Tile: the type of one of its bindings reads Kind from ${root}/shared/kind, which a module of the library must export for the applications to read it.`
    ].join('\n'));
  });
});

describe('createLibraryPackageJson()', () => {
  /**
   * The packages of Xaendar a package imports when it imports only core, which it requires anyway.
   */
  const NONE: ReadonlySet<string> = new Set(['@xaendar/core']);

  it('exports the entry and the exported modules with their declarations and the code of the server, requiring the Xaendar packages, leaving out the fields of the development and naming source files', () => {
    const source = {
      name: '@acme/ui',
      version: '1.4.0',
      description: 'Components',
      scripts: { test: 'xd test' },
      devDependencies: { vitest: '^5.0.0' },
      files: ['dist'],
      main: 'src/public-api.ts',
      module: 'src/public-api.ts',
      browser: 'src/public-api.ts',
      typings: 'src/public-api.ts',
      unpkg: 'dist/ui.js',
      jsdelivr: 'dist/ui.js',
      peerDependencies: { '@xaendar/core': '^1.0.0', lit: '^3.0.0' },
      peerDependenciesMeta: { lit: { optional: true } }
    };

    expect(createLibraryPackageJson(source, analysisOf([]), true, '1.2.0', NONE)).toEqual({
      name: '@acme/ui',
      version: '1.4.0',
      description: 'Components',
      peerDependencies: { '@xaendar/core': '^1.2.0', '@xaendar/ssr': '^1.2.0', lit: '^3.0.0' },
      peerDependenciesMeta: { lit: { optional: true }, '@xaendar/ssr': { optional: true } },
      type: 'module',
      types: './public-api.d.ts',
      exports: {
        '.': { types: './public-api.d.ts', 'xaendar-server': './server/public-api.js', default: './public-api.js' },
        './card': { types: './card.d.ts', 'xaendar-server': './server/card.js', default: './card.js' },
        './package.json': './package.json',
        './xaendar-manifest.json': './xaendar-manifest.json'
      },
      sideEffects: ['./card.js', './server/card.js', './tile.js', './server/tile.js', './chunks/*.js', './server/chunks/*.js'],
      xaendar: { manifest: './xaendar-manifest.json' }
    });
  });

  it('keeps the signals the library declares, which the compiler of the applications reads', () => {
    const signals = { functions: ['store'] };

    expect(createLibraryPackageJson({ name: '@acme/ui', xaendar: { signals } }, analysisOf([]), false, '1.2.0', NONE).xaendar).toEqual({ manifest: './xaendar-manifest.json', signals });
  });

  it('keeps the peer dependencies on core and ssr a library declares at the exact version compiling it', () => {
    const source = { name: '@acme/ui', peerDependencies: { '@xaendar/core': '1.2.0', '@xaendar/ssr': '1.2.0' } };

    expect(createLibraryPackageJson(source, analysisOf([]), true, '1.2.0', NONE).peerDependencies).toEqual({ '@xaendar/core': '1.2.0', '@xaendar/ssr': '1.2.0' });
    expect(createLibraryPackageJson(source, analysisOf([]), true, '1.3.0', NONE).peerDependencies).toEqual({ '@xaendar/core': '^1.3.0', '@xaendar/ssr': '^1.3.0' });
  });

  it('requires the other packages of Xaendar the package imports, unless the library declares them or is one of them', () => {
    const imported = new Set(['@xaendar/directives', '@xaendar/core', '@xaendar/types', '@xaendar/forms', '@xaendar/internals', '@xaendar/ssr', '@xaendar/kit', '@xaendar/common']);
    const source = {
      name: '@xaendar/kit',
      dependencies: { '@xaendar/types': '1.0.0' },
      optionalDependencies: { '@xaendar/forms': '^1.0.0' },
      peerDependencies: { '@xaendar/internals': '1.0.0' }
    };

    expect(createLibraryPackageJson(source, analysisOf([]), true, '1.2.0', imported).peerDependencies).toEqual({
      '@xaendar/common': '^1.2.0',
      '@xaendar/core': '^1.2.0',
      '@xaendar/directives': '^1.2.0',
      '@xaendar/internals': '1.0.0',
      '@xaendar/ssr': '^1.2.0'
    });
    expect(Object.keys(createLibraryPackageJson(source, analysisOf([]), false, '1.2.0', imported).peerDependencies!)).toEqual(['@xaendar/internals', '@xaendar/core', '@xaendar/common', '@xaendar/directives', '@xaendar/ssr']);
  });

  it('lists the entry among the side effects when it runs code of its own, unless the library declares none', () => {
    expect(createLibraryPackageJson({ name: '@acme/ui' }, analysisOf([], false, true), true, '1.2.0', NONE).sideEffects).toEqual(['./public-api.js', './server/public-api.js', './card.js', './server/card.js', './tile.js', './server/tile.js', './chunks/*.js', './server/chunks/*.js']);
    expect(createLibraryPackageJson({ name: '@acme/ui', sideEffects: ['./src/setup.ts'] }, analysisOf([], false, true), false, '1.2.0', NONE).sideEffects).toEqual(['./public-api.js', './card.js', './tile.js', './chunks/*.js']);
    expect(createLibraryPackageJson({ name: '@acme/ui', sideEffects: false }, analysisOf([], false, true), false, '1.2.0', NONE).sideEffects).toEqual(['./card.js', './tile.js', './chunks/*.js']);
  });

  it('exports each secondary entry by its path, leading to its module and its declarations, listed among the side effects when it runs code of its own', () => {
    const analysis: LibraryAnalysis = Object.assign(analysisOf([], false, true), {
      secondaryEntries: { './testing': { name: 'testing/index', sideEffects: false }, './setup': { name: 'setup/setup', sideEffects: true }, './tile': { name: 'tile', sideEffects: true } },
      exports: { '.': { Card: 'card#Card' }, './testing': {}, './setup': {}, './tile': {}, './card': { Card: 'card#Card' } }
    });
    const packageJson = createLibraryPackageJson({ name: '@acme/ui' }, analysis, true, '1.2.0', NONE);

    expect(packageJson.exports).toEqual({
      '.': { types: './public-api.d.ts', 'xaendar-server': './server/public-api.js', default: './public-api.js' },
      './testing': { types: './testing/index.d.ts', 'xaendar-server': './server/testing/index.js', default: './testing/index.js' },
      './setup': { types: './setup/setup.d.ts', 'xaendar-server': './server/setup/setup.js', default: './setup/setup.js' },
      './tile': { types: './tile.d.ts', 'xaendar-server': './server/tile.js', default: './tile.js' },
      './card': { types: './card.d.ts', 'xaendar-server': './server/card.js', default: './card.js' },
      './package.json': './package.json',
      './xaendar-manifest.json': './xaendar-manifest.json'
    });
    expect(packageJson.sideEffects).toEqual(['./public-api.js', './server/public-api.js', './setup/setup.js', './server/setup/setup.js', './tile.js', './server/tile.js', './card.js', './server/card.js', './chunks/*.js', './server/chunks/*.js']);
    expect(createLibraryPackageJson({ name: '@acme/ui', sideEffects: false }, analysis, false, '1.2.0', NONE).sideEffects).toEqual(['./card.js', './tile.js', './chunks/*.js']);
  });

  it('lists the modules its entries export from among the side effects, since a component may import one for its own, exporting none by its path', () => {
    const analysis = Object.assign(analysisOf([]), { reExports: ['price/price'] });
    const packageJson = createLibraryPackageJson({ name: '@acme/ui' }, analysis, true, '1.2.0', NONE);

    expect(packageJson.sideEffects).toEqual(['./card.js', './server/card.js', './tile.js', './server/tile.js', './price/price.js', './server/price/price.js', './chunks/*.js', './server/chunks/*.js']);
    expect(Object.keys(packageJson.exports as object)).toEqual(['.', './card', './package.json', './xaendar-manifest.json']);
    expect(createLibraryPackageJson({ name: '@acme/ui', sideEffects: false }, analysis, false, '1.2.0', NONE).sideEffects).toEqual(['./card.js', './tile.js', './price/price.js', './chunks/*.js']);
  });

  it('exports the module defining its elements, a side effect, the declarations typing them in JSX and in Vue, and its Custom Elements Manifest, when the library defines elements', () => {
    const analysis = analysisOf([['card#Card', component('Card', 'number')]]);
    const packageJson = createLibraryPackageJson({ name: '@acme/ui' }, analysis, false, '1.2.0', NONE);

    expect(packageJson.exports).toMatchObject({
      './elements': { types: './xaendar-elements.d.ts', default: './xaendar-elements.js' },
      './jsx': { types: './xaendar-jsx.d.ts' },
      './vue': { types: './xaendar-vue.d.ts' },
      './custom-elements.json': './custom-elements.json'
    });
    expect(packageJson.customElements).toBe('./custom-elements.json');
    expect(packageJson.sideEffects).toEqual(['./card.js', './tile.js', './xaendar-elements.js', './chunks/*.js']);

    const rendering = createLibraryPackageJson({ name: '@acme/ui', sideEffects: false }, analysis, true, '1.2.0', NONE);
    expect(rendering.exports).toMatchObject({ './elements': { types: './xaendar-elements.d.ts', 'xaendar-server': './server/xaendar-elements.js', default: './xaendar-elements.js' } });
    expect(rendering.sideEffects).toEqual(expect.arrayContaining(['./xaendar-elements.js', './server/xaendar-elements.js']));
  });

  it('exports the module defining its elements alone when they are all customized built-in ones, whose tags need no types', () => {
    const packageJson = createLibraryPackageJson({ name: '@acme/ui' }, analysisOf([['card#Card', { ...component('Card', 'number'), extends: 'button' }]]), false, '1.2.0', NONE);

    expect(packageJson.exports).toHaveProperty(['./elements'], { types: './xaendar-elements.d.ts', default: './xaendar-elements.js' });
    expect(packageJson.exports).not.toHaveProperty(['./jsx']);
    expect(packageJson).not.toHaveProperty('customElements');
    expect(packageJson.sideEffects).toEqual(['./card.js', './tile.js', './xaendar-elements.js', './chunks/*.js']);
  });

  it('exports only the code of the browser of a library not rendering on the server', () => {
    const packageJson = createLibraryPackageJson({ name: '@acme/ui' }, analysisOf([]), false, '1.2.0', NONE);

    expect(packageJson.exports).toEqual({
      '.': { types: './public-api.d.ts', default: './public-api.js' },
      './card': { types: './card.d.ts', default: './card.js' },
      './package.json': './package.json',
      './xaendar-manifest.json': './xaendar-manifest.json'
    });
    expect(packageJson).not.toHaveProperty('customElements');
    expect(packageJson.sideEffects).toEqual(['./card.js', './tile.js', './chunks/*.js']);
    expect(packageJson.peerDependencies).toEqual({ '@xaendar/core': '^1.2.0' });
    expect(packageJson).not.toHaveProperty('peerDependenciesMeta');
  });
});

describe('findUndeclaredTypePackages()', () => {
  it('leaves out the library itself, the packages it requires in any way, and the ones whose types it requires', () => {
    const packageJson = {
      name: '@acme/ui',
      dependencies: { clsx: '^2.0.0', '@types/react': '^19.0.0' },
      peerDependencies: { '@acme/kit': '^1.0.0', '@types/acme__legacy': '^1.0.0' },
      optionalDependencies: { sharp: '^1.0.0' },
      devDependencies: { zod: '^4.0.0' }
    };

    expect(findUndeclaredTypePackages(new Set(['zod', 'clsx', 'react', '@acme/ui', '@acme/kit', '@acme/legacy', 'sharp', '@types/node']), packageJson)).toEqual(['@types/node', 'zod']);
    expect(findUndeclaredTypePackages(new Set(['@types/node']), { name: '@acme/ui', peerDependencies: { '@types/node': '>=22' } })).toEqual([]);
  });
});
