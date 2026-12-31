import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { analyzeLibrary, createLibraryProgram } from './library-analysis.utils';

/**
 * Temporary directory holding the fixture libraries.
 */
let root: string;

/**
 * Incrementing id giving each case a library of its own.
 */
let counter = 0;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-analysis-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Writes a library whose `tsconfig.json` includes its sources, with the given files.
 *
 * @param files - The files, by path relative to the folder of the library.
 * @returns The library, its entry `src/public-api.ts`.
 */
function writeLibrary(files: Record<string, string>): WorkspaceLibrary {
  const libraryRoot = `${root}/case-${counter++}`;
  const all: Record<string, string> = Object.assign({ 'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', noEmit: true }, include: ['**/*.ts'] }) }, files);
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(`${libraryRoot}/${path}`), { recursive: true });
    writeFileSync(`${libraryRoot}/${path}`, content);
  }

  return { name: '@acme/ui', root: libraryRoot, entry: `${libraryRoot}/src/public-api.ts`, ssr: false, customElements: [] };
}

/**
 * The source of a module declaring a component.
 */
const component = (className: string, selector: string) => `@WebComponent({ selector: '${selector}', templateUrl: './card.html' })\nexport class ${className} {}\n`;

describe('createLibraryProgram()', () => {
  it('emits only the declarations of the sources, relative to the folder of the entry, into the folder of the build', () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export const a = 1;\n' });
    const options = createLibraryProgram(library, '/out').getCompilerOptions();

    expect(options).toMatchObject({ noEmit: false, declaration: true, emitDeclarationOnly: true, declarationMap: false, sourceMap: false, rootDir: `${library.root}/src`, outDir: '/out' });
  });

  it('fails on a tsconfig.json that cannot be read, whose options and files would be the default ones', () => {
    const library = writeLibrary({ 'tsconfig.json': '{ "extends": "./missing.json" }', 'src/public-api.ts': 'export const a = 1;\n' });

    expect(() => createLibraryProgram(library, '/out')).toThrow(/^The TypeScript configuration of the project cannot be read:\n.*missing\.json/);
  });

  it('leaves out the stories of the components, no part of the package', () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export const a = 1;\n', 'src/card/card.stories.ts': 'export default {};\n' });

    expect(createLibraryProgram(library, '/out').getRootFileNames()).toEqual([`${library.root}/src/public-api.ts`]);
  });

  it('leaves out the options sending the declarations elsewhere, writing the files of an incremental build or of the source maps', () => {
    const library = writeLibrary({
      'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', declaration: true, declarationDir: './types', sourceMap: true, inlineSources: true, mapRoot: './maps', sourceRoot: './src', composite: true, incremental: true, tsBuildInfoFile: './build.tsbuildinfo' }, include: ['**/*.ts'] }),
      'src/public-api.ts': 'export const a = 1;\n'
    });
    const program = createLibraryProgram(library, '/out');

    expect(program.getCompilerOptions()).toMatchObject({ declarationDir: undefined, outFile: undefined, composite: false, incremental: false, tsBuildInfoFile: undefined, outDir: '/out', inlineSources: false, mapRoot: undefined, sourceRoot: undefined });
    expect(program.getOptionsDiagnostics()).toEqual([]);
  });

  it('reads the libraries of the workspace it depends on from their builds', () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export const a = 1;' });
    const options = createLibraryProgram(Object.assign({ dependencies: { '@acme/ui': '/ws/dist/ui' } }, library), '/out').getCompilerOptions();

    expect(options.paths).toEqual({ '@acme/ui': ['/ws/dist/ui'], '@acme/ui/*': ['/ws/dist/ui/*'] });
  });
});

describe('analyzeLibrary()', () => {
  it('makes an entry of every module declaring a component or a directive, and exports the modules of the exported ones', async () => {
    const library = writeLibrary({
      'src/public-api.ts': 'export * from \'./card/card.xd.component\';\nexport { TipDirective as Tip } from \'./tip/tip.directive\';\nexport const VERSION = 1;\nexport class Plain {}\n',
      'src/card/card.xd.component.ts': component('CardComponent', 'ui-card'),
      'src/tip/tip.directive.ts': '@Directive({ selector: \'uiTip\' })\nexport class TipDirective {}\n',
      'src/inner/inner.xd.component.ts': component('InnerComponent', 'ui-inner'),
      'src/utils/format.ts': 'export function format(): string { return \'\'; }\n'
    });
    const src = `${library.root}/src`;

    const analysis = await analyzeLibrary(library, createLibraryProgram(library, '/out'));

    expect(analysis.base).toBe(src);
    expect(analysis.entry).toBe('public-api');
    expect(analysis.entries).toEqual({
      'public-api': `${src}/public-api.ts`,
      'card/card.xd.component': `${src}/card/card.xd.component.ts`,
      'tip/tip.directive': `${src}/tip/tip.directive.ts`,
      'inner/inner.xd.component': `${src}/inner/inner.xd.component.ts`
    });
    expect([...analysis.modules.values()].sort()).toEqual(['card/card.xd.component', 'inner/inner.xd.component', 'tip/tip.directive']);
    expect(analysis.exports).toEqual({
      '.': { CardComponent: 'card/card.xd.component#CardComponent', Tip: 'tip/tip.directive#TipDirective' },
      './card/card.xd.component': { CardComponent: 'card/card.xd.component#CardComponent' },
      './tip/tip.directive': { TipDirective: 'tip/tip.directive#TipDirective' }
    });
    expect([...analysis.declarations.keys()].sort()).toEqual(['card/card.xd.component#CardComponent', 'tip/tip.directive#TipDirective']);
    expect(analysis.declarations.get('tip/tip.directive#TipDirective')).toMatchObject({ type: 'directive', selector: 'uiTip' });
    expect([...analysis.selectors].sort()).toEqual(['@@uiTip', 'ui-card', 'ui-inner']);
    expect(analysis.secondaryEntries).toEqual({});
  });

  it('makes an entry of each secondary entry, named after its path, exporting what it exports and the modules of its components', async () => {
    const library = writeLibrary({
      'src/public-api.ts': 'export * from \'./card/card.xd.component\';\n',
      'src/card/card.xd.component.ts': component('CardComponent', 'ui-card'),
      'src/forms/forms.ts': 'export { FieldComponent } from \'./field.xd.component\';\n',
      'src/forms/field.xd.component.ts': component('FieldComponent', 'ui-field'),
      'src/testing/index.ts': 'export function cardHarness(): void {}\n',
      'src/testing/setup.ts': 'globalThis.setup = true;\n'
    });
    const src = `${library.root}/src`;
    const withEntries = Object.assign({}, library, { entries: { './forms': `${src}/forms/forms.ts`, './testing': `${src}/testing/index.ts`, './testing/setup': `${src}/testing/setup.ts` } });

    const analysis = await analyzeLibrary(withEntries, createLibraryProgram(withEntries, '/out'));

    expect(analysis.entries).toEqual({
      'public-api': `${src}/public-api.ts`,
      'card/card.xd.component': `${src}/card/card.xd.component.ts`,
      'forms/field.xd.component': `${src}/forms/field.xd.component.ts`,
      'forms/forms': `${src}/forms/forms.ts`,
      'testing/index': `${src}/testing/index.ts`,
      'testing/setup': `${src}/testing/setup.ts`
    });
    expect(analysis.secondaryEntries).toEqual({
      './forms': { name: 'forms/forms', sideEffects: false },
      './testing': { name: 'testing/index', sideEffects: false },
      './testing/setup': { name: 'testing/setup', sideEffects: true }
    });
    expect(analysis.exports).toEqual({
      '.': { CardComponent: 'card/card.xd.component#CardComponent' },
      './forms': { FieldComponent: 'forms/field.xd.component#FieldComponent' },
      './testing': {},
      './testing/setup': {},
      './card/card.xd.component': { CardComponent: 'card/card.xd.component#CardComponent' },
      './forms/field.xd.component': { FieldComponent: 'forms/field.xd.component#FieldComponent' }
    });
    expect([...analysis.declarations.keys()].sort()).toEqual(['card/card.xd.component#CardComponent', 'forms/field.xd.component#FieldComponent']);
  });

  it.each([
    ['./elements', 'a file the build writes'],
    ['./jsx', 'a file the build writes'],
    ['./vue', 'a file the build writes'],
    ['./custom-elements.json', 'a file the build writes'],
    ['./package.json', 'a file the build writes'],
    ['./xaendar-manifest.json', 'a file the build writes'],
    ['./card/card.xd.component', 'the module of a component or of a directive']
  ])('throws on a secondary entry taking the path %s', async (path, owner) => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n', 'src/card/card.xd.component.ts': component('CardComponent', 'ui-card'), 'src/testing/index.ts': 'export {};\n' });
    const withEntries = Object.assign({}, library, { entries: { [path]: `${library.root}/src/testing/index.ts` } });

    await expect(analyzeLibrary(withEntries, createLibraryProgram(withEntries, '/out'))).rejects.toThrow(new XaendarPluginError(`The secondary entry ${path} of @acme/ui takes the path of the exports its package gives to ${owner}: choose another path.`));
  });

  it('reserves the path ./angular only for the wrappers of a library writing them', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n', 'src/angular/index.ts': 'export {};\n' });
    const own = Object.assign({}, library, { entries: { './angular': `${library.root}/src/angular/index.ts` } });
    const written = Object.assign({}, own, { wrappers: ['angular'] });

    expect((await analyzeLibrary(own, createLibraryProgram(own, '/out'))).secondaryEntries).toHaveProperty(['./angular']);
    await expect(analyzeLibrary(written, createLibraryProgram(written, '/out'))).rejects.toThrow(new XaendarPluginError('The secondary entry ./angular of @acme/ui takes the path of the exports its package gives to a file the build writes: choose another path.'));
  });

  it('throws on a secondary entry whose module is missing or is not a file of the program', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n' });
    const missing = `${library.root}/src/testing/index.ts`;
    const withEntries = Object.assign({}, library, { entries: { './testing': missing } });

    await expect(analyzeLibrary(withEntries, createLibraryProgram(withEntries, '/out'))).rejects.toThrow(new XaendarPluginError(`The module ${missing} of the secondary entry ./testing of @acme/ui is missing or is not a file of the program of its tsconfig.json: write its path with its extension, relative to the folder of the library, such as src/testing/index.ts, and include it.`));
  });

  it('throws on a secondary entry whose module is outside of the folder of the entry', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n', 'testing/index.ts': 'export {};\n' });
    const outside = `${library.root}/testing/index.ts`;
    const withEntries = Object.assign({}, library, { entries: { './testing': outside } });

    await expect(analyzeLibrary(withEntries, createLibraryProgram(withEntries, '/out'))).rejects.toThrow(new XaendarPluginError(`The module ${outside} of the secondary entry ./testing of @acme/ui is outside of ${library.root}/src, the folder of the entry, which the package keeps the paths of the modules relative to: move it there.`));
  });

  it('throws on a secondary entry in the folder server of a library rendering on the server, where its build for the server goes', async () => {
    const files = { 'src/public-api.ts': 'export {};\n', 'src/server/index.ts': 'export {};\n' };
    const library = writeLibrary(files);
    const entries = { './server': `${library.root}/src/server/index.ts` };
    const rendering = Object.assign({}, library, { ssr: true, entries });
    const browserOnly = Object.assign({}, library, { entries });

    await expect(analyzeLibrary(rendering, createLibraryProgram(rendering, '/out'))).rejects.toThrow(new XaendarPluginError(`The module ${library.root}/src/server/index.ts of the secondary entry ./server of @acme/ui is in ${library.root}/src/server, the folder of the package holding the build for the server of the library, which renders on the server: move it to another folder.`));
    expect((await analyzeLibrary(browserOnly, createLibraryProgram(browserOnly, '/out'))).secondaryEntries).toEqual({ './server': { name: 'server/index', sideEffects: false } });
  });

  it('makes an entry of each other module its entries export from, through other re-exports too', async () => {
    const library = writeLibrary({
      'src/public-api.ts': 'import { TOKEN } from \'./token/token\';\nexport * from \'./card/card.xd.component\';\nexport * from \'./utils/index\';\nexport * as icons from \'./icons/icons\';\nexport type { Service } from \'./service/service\';\nexport type { Tone } from \'./types/tone.type\';\nexport { join } from \'../outside/join\';\nexport { declared } from \'./declared\';\nexport { TOKEN };\nexport const VERSION = 1;\n',
      'src/card/card.xd.component.ts': `${component('CardComponent', 'ui-card')}export const CARD_SIZE = 1;\n`,
      'src/utils/index.ts': 'export * from \'./format\';\nexport { default as register } from \'./register\';\n',
      'src/utils/format.ts': 'import { inner } from \'./inner\';\nexport function format(): string { return inner; }\nexport const LOCALE = \'en\';\n',
      'src/utils/inner.ts': 'export const inner = \'\';\n',
      'src/utils/register.ts': 'export default function register(): void {}\nregister();\n',
      'src/icons/icons.ts': 'export const ICONS = [];\n',
      'src/token/token.ts': 'export const TOKEN = new Map();\n',
      'src/service/service.ts': 'export class Service {}\n',
      'src/types/tone.type.ts': 'export type Tone = string;\n',
      'src/declared.d.ts': 'export declare const declared: string;\n',
      'src/testing/index.ts': 'export { harness } from \'./harness\';\n',
      'src/testing/harness.ts': 'export function harness(): void {}\n',
      'outside/join.ts': 'export function join(): void {}\n'
    });
    const withEntries = Object.assign({}, library, { ssr: true, entries: { './testing': `${library.root}/src/testing/index.ts` } });

    const analysis = await analyzeLibrary(withEntries, createLibraryProgram(withEntries, '/out'));

    expect(analysis.reExports).toEqual(['icons/icons', 'token/token', 'utils/register', 'utils/format', 'testing/harness']);
    expect(Object.keys(analysis.entries).sort()).toEqual(['card/card.xd.component', 'icons/icons', 'public-api', 'testing/harness', 'testing/index', 'token/token', 'utils/format', 'utils/register']);
    expect(analysis.entries['utils/format']).toBe(`${library.root}/src/utils/format.ts`);
    expect(Object.keys(analysis.exports)).toEqual(['.', './testing', './card/card.xd.component']);
  });

  it('throws on a module its entry exports from in the folder server of a library rendering on the server, where its build for the server goes', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export { render } from \'./server/render\';\n', 'src/server/render.ts': 'export function render(): void {}\n' });
    const rendering = Object.assign({}, library, { ssr: true });

    await expect(analyzeLibrary(rendering, createLibraryProgram(rendering, '/out'))).rejects.toThrow(new XaendarPluginError(`${library.root}/src/server/render.ts, which @acme/ui exports render from, is in ${library.root}/src/server, the folder of the package holding the build for the server of the library, which renders on the server: move it to another folder.`));
    expect((await analyzeLibrary(library, createLibraryProgram(library, '/out'))).reExports).toEqual(['server/render']);
  });

  it('reads the modules the files of its tsconfig.json import, which may list its entry alone', async () => {
    const library = writeLibrary({
      'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext' }, files: ['src/public-api.ts'] }),
      'src/public-api.ts': 'export * from \'./card/card.xd.component\';\n',
      'src/card/card.xd.component.ts': component('CardComponent', 'ui-card')
    });

    const analysis = await analyzeLibrary(library, createLibraryProgram(library, '/out'));

    expect(analysis.entries).toEqual({ 'public-api': library.entry, 'card/card.xd.component': `${library.root}/src/card/card.xd.component.ts` });
    expect(analysis.exports['.']).toEqual({ CardComponent: 'card/card.xd.component#CardComponent' });
  });

  it.each([
    ['an import for its side effects', 'import \'./setup\';\nexport * from \'./card/card.xd.component\';\n', true],
    ['a call', 'import { register } from \'./setup\';\nregister();\n', true],
    ['a loop', 'for (const name of [\'a\']) {\n  console.log(name);\n}\n', true],
    ['a variable whose value a call gives', 'import { register } from \'./setup\';\nconst off = register();\n', true],
    ['a static block', 'export class Plain {\n  static { customElements.define(\'ui-plain\', this); }\n}\n', true],
    ['a decorator of a class, and of one of its members', 'const mark = (_value: unknown, _context: unknown): void => {};\nexport class Plain {\n  @mark\n  public run(): void {}\n}\n', true],
    ['a variable, a class, an enum and a default export calling nothing yet', 'import { register } from \'./setup\';\nexport const VERSION = 1;\nexport const later = () => register();\nexport class Plain {\n  public static size = 1;\n  public value = register();\n  public run(): void { register(); }\n}\nexport enum Size { Small }\nexport default VERSION;\n', false],
    ['imports, re-exports, types, interfaces, functions and ambient declarations only', 'import { register } from \'./setup\';\nimport type { Setup } from \'./setup\';\nexport * from \'./card/card.xd.component\';\nexport { register };\nexport type Kind = Setup;\nexport interface Shape { size: number }\nexport function format(): string { return \'\'; }\ndeclare const injected: string;\nexport {};\n', false]
  ])('tells whether the entry runs code of its own: %s', async (_name, entry, expected) => {
    const library = writeLibrary({ 'src/public-api.ts': entry, 'src/setup.ts': 'export type Setup = string;\nexport function register(): void {}\n', 'src/card/card.xd.component.ts': component('CardComponent', 'ui-card') });

    expect((await analyzeLibrary(library, createLibraryProgram(library, '/out'))).entrySideEffects).toBe(expected);
  });

  it('exports nothing from an entry that is not a module', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'const local = 1;\n', 'src/card/card.xd.component.ts': component('CardComponent', 'ui-card') });

    const analysis = await analyzeLibrary(library, createLibraryProgram(library, '/out'));

    expect(analysis.exports).toEqual({ '.': {} });
    expect(analysis.declarations.size).toBe(0);
    expect(analysis.selectors).toEqual(['ui-card']);
  });

  it('throws on an entry that is not a file of the program, such as a path without its extension', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n' });
    const extensionless = Object.assign({}, library, { entry: `${library.root}/src/public-api` });

    await expect(analyzeLibrary(extensionless, createLibraryProgram(extensionless, '/out'))).rejects.toThrow(new XaendarPluginError(`The entry ${library.root}/src/public-api of @acme/ui is not a file of the program of its tsconfig.json: write its path with its extension, such as src/public-api.ts, and include it.`));
  });

  it('throws on a component declared outside of the folder of the entry', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n', 'other/card.xd.component.ts': component('CardComponent', 'ui-card') });

    await expect(analyzeLibrary(library, createLibraryProgram(library, '/out'))).rejects.toThrow(new XaendarPluginError(`${library.root}/other/card.xd.component.ts declares a component or a directive outside of ${library.root}/src, the folder of the entry of @acme/ui.`));
  });

  it('throws on a component declared in the folder server of a library rendering on the server, where its build for the server goes', async () => {
    const files = { 'src/public-api.ts': 'export {};\n', 'src/server/card.xd.component.ts': component('CardComponent', 'ui-card') };
    const library = Object.assign(writeLibrary(files), { ssr: true });
    const browserOnly = writeLibrary(files);

    await expect(analyzeLibrary(library, createLibraryProgram(library, '/out'))).rejects.toThrow(new XaendarPluginError(`${library.root}/src/server/card.xd.component.ts declares a component or a directive in ${library.root}/src/server, the folder of the package holding the build for the server of @acme/ui, which renders on the server: move it to another folder.`));
    expect((await analyzeLibrary(browserOnly, createLibraryProgram(browserOnly, '/out'))).entries).toHaveProperty('server/card.xd.component');
  });

  it('throws on a component declared in a module whose path the package gives to a file the build writes', async () => {
    const library = writeLibrary({ 'src/public-api.ts': 'export {};\n', 'src/elements.ts': component('CardComponent', 'ui-card') });

    await expect(analyzeLibrary(library, createLibraryProgram(library, '/out'))).rejects.toThrow(new XaendarPluginError(`${library.root}/src/elements.ts declares a component or a directive and takes the path ./elements of the exports the package of @acme/ui gives to a file the build writes: rename it.`));
  });

  it('throws on a selector declared twice', async () => {
    const library = writeLibrary({
      'src/public-api.ts': 'export {};\n',
      'src/card.xd.component.ts': component('CardComponent', 'ui-card'),
      'src/tile.xd.component.ts': component('TileComponent', 'ui-card')
    });

    await expect(analyzeLibrary(library, createLibraryProgram(library, '/out'))).rejects.toThrow(new XaendarPluginError('The selector "ui-card" of TileComponent is declared twice in @acme/ui.'));
  });
});
