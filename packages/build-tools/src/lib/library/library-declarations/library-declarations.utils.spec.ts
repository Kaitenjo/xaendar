import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type Bundle, type CustomTransformers, type Diagnostic, factory, type Program, type TransformationContext, type TransformerFactory } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import { createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { checkLibraryDeclarations, emitLibraryDeclarations } from './library-declarations.utils';

/**
 * Temporary directory holding the fixture libraries and their builds.
 */
let root: string;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-declarations-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * A diagnostic of TypeScript.
 */
const DIAGNOSTIC = { category: 1, code: 6059, file: undefined, start: undefined, length: undefined, messageText: 'File is not under rootDir.' } as Diagnostic;

/**
 * Writes a library whose `tsconfig.json` leads `@ui/*` to its sources, and emits its declarations into its folder
 * `dist`.
 *
 * @param name - The name of the folder of the library.
 * @param files - The files of the library, by path relative to its folder.
 * @param xaendarPackages - The packages of Xaendar the declarations import, filled.
 * @param typePackages - The other packages they import, filled.
 * @returns The folder of the declarations.
 */
function emitLibrary(name: string, files: Record<string, string>, xaendarPackages = new Set<string>(), typePackages = new Set<string>()): string {
  const libraryRoot = `${root}/${name}`;
  const all: Record<string, string> = Object.assign({
    'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', noEmit: true, strict: true, paths: { '@ui/*': ['./src/*'] } }, include: ['src/**/*.ts'] })
  }, files);
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(`${libraryRoot}/${path}`), { recursive: true });
    writeFileSync(`${libraryRoot}/${path}`, content);
  }

  const library = { name: '@acme/ui', root: libraryRoot, entry: `${libraryRoot}/src/public-api.ts`, ssr: false, customElements: [] };
  const analysis = { base: `${libraryRoot}/src`, entries: { 'public-api': library.entry } };
  emitLibraryDeclarations(createLibraryProgram(library, `${libraryRoot}/dist`), analysis, xaendarPackages).forEach(typePackage => typePackages.add(typePackage));
  return `${libraryRoot}/dist`;
}

describe('emitLibraryDeclarations()', () => {
  it('writes the paths leading to the modules of the library relative to the declarations, with the extension of the build', () => {
    const dist = emitLibrary('relative', {
      'src/public-api.ts': 'export * from \'./card/card\';\nexport { Size } from \'@ui/card/size\';\n',
      'src/card/size.ts': 'export type Size = \'small\' | \'large\';\n',
      'src/card/card.ts': 'import type { Size } from \'@ui/card/size\';\nexport class Card {\n  public size: Size = \'small\';\n  public tile(): import(\'./size\').Size { return this.size; }\n  public element: HTMLElement | undefined;\n}\n'
    });

    expect(readFileSync(`${dist}/public-api.d.ts`, 'utf-8')).toBe('export * from "./card/card.js";\nexport { Size } from "./card/size.js";\n');
    const card = readFileSync(`${dist}/card/card.d.ts`, 'utf-8');
    expect(card).toContain('import type { Size } from "./size.js";');
    expect(card).toContain('tile(): import("./size.js").Size;');
    expect(card).toContain('element: HTMLElement | undefined;');
  });

  it('writes a relative path to a module of a folder whose name starts with a dot', () => {
    const dist = emitLibrary('dot-folder', {
      'src/public-api.ts': 'export * from \'@ui/.shared/badge\';\n',
      'src/.shared/badge.ts': 'export class Badge {\n  public label = \'\';\n}\n'
    });

    expect(readFileSync(`${dist}/public-api.d.ts`, 'utf-8')).toBe('export * from "./.shared/badge.js";\n');
  });

  it('writes the declarations of a .mts module, and the ones written by hand, as .d.ts files, which the package.json names', () => {
    const dist = emitLibrary('mts', {
      'src/public-api.ts': 'export * from \'./tools/format.mjs\';\nexport type { Theme } from \'./tools/theme.mjs\';\n',
      'src/tools/format.mts': 'export const format = (value: number): string => `${value}`;\n',
      'src/tools/theme.d.mts': 'export type Theme = string;\n'
    });

    expect(readFileSync(`${dist}/public-api.d.ts`, 'utf-8')).toBe('export * from "./tools/format.js";\nexport type { Theme } from "./tools/theme.js";\n');
    expect(readFileSync(`${dist}/tools/format.d.ts`, 'utf-8')).toBe('export declare const format: (value: number) => string;\n');
    expect(readFileSync(`${dist}/tools/theme.d.ts`, 'utf-8')).toBe('export type Theme = string;\n');
  });

  it('writes the declaration files of the library, and leaves the paths of the packages and the ones written so already', () => {
    const dist = emitLibrary('declaration-files', {
      'src/public-api.ts': 'export * from \'./card/card.js\';\nexport type { Legacy } from \'@ui/types/legacy\';\nexport type { Fake } from \'fake-pkg\';\nexport type { Missing } from \'missing-pkg\';\n',
      'src/card/card.ts': 'import type { Fake } from \'fake-pkg\';\nexport class Card {\n  public fake: Fake = \'\';\n  public other(): import(\'fake-pkg\').Fake { return this.fake; }\n}\n',
      'src/types/legacy.d.ts': 'import type { Card } from \'@ui/card/card\';\nimport type { Tile } from \'@ui/types/tile\';\nexport type Legacy = Card | Tile;\n',
      'src/types/tile.d.ts': 'export type Tile = number;\n',
      'src/types/theme.d.ts': 'export type Theme = \'dark\' | \'light\';\n',
      'node_modules/fake-pkg/package.json': JSON.stringify({ name: 'fake-pkg', types: 'index.d.ts' }),
      'node_modules/fake-pkg/index.d.ts': 'export type Fake = string;\n'
    });

    expect(readFileSync(`${dist}/public-api.d.ts`, 'utf-8')).toBe([
      'export * from \'./card/card.js\';',
      'export type { Legacy } from "./types/legacy.js";',
      'export type { Fake } from \'fake-pkg\';',
      'export type { Missing } from \'missing-pkg\';',
      ''
    ].join('\n'));
    expect(readFileSync(`${dist}/types/legacy.d.ts`, 'utf-8')).toBe('import type { Card } from "../card/card.js";\nimport type { Tile } from "./tile.js";\nexport type Legacy = Card | Tile;\n');
    expect(readFileSync(`${dist}/types/tile.d.ts`, 'utf-8')).toBe('export type Tile = number;\n');
    // The types of the manifest may read a declaration file no declaration imports
    expect(readFileSync(`${dist}/types/theme.d.ts`, 'utf-8')).toBe('export type Theme = \'dark\' | \'light\';\n');
    const card = readFileSync(`${dist}/card/card.d.ts`, 'utf-8');
    expect(card).toContain('import type { Fake } from \'fake-pkg\';');
    expect(card).toContain('other(): import(\'fake-pkg\').Fake;');
  });

  it('records the packages of Xaendar the declarations import, type-only imports and import() types included', () => {
    const xaendarPackages = new Set<string>();
    emitLibrary('xaendar-packages', {
      'src/public-api.ts': 'export * from \'./card/card\';\nexport type { Theme } from \'@xaendar/theme\';\n',
      'src/card/card.ts': 'import type { Mode } from \'@xaendar/types/mode\';\nexport class Card {\n  public mode: Mode = \'a\';\n  public focus(): import(\'@xaendar/focus\').Focus { return 1; }\n}\n',
      'node_modules/@xaendar/types/package.json': JSON.stringify({ name: '@xaendar/types', exports: { './mode': { types: './mode.d.ts' } } }),
      'node_modules/@xaendar/types/mode.d.ts': 'export type Mode = string;\n',
      'node_modules/@xaendar/theme/package.json': JSON.stringify({ name: '@xaendar/theme', types: 'index.d.ts' }),
      'node_modules/@xaendar/theme/index.d.ts': 'export type Theme = string;\n',
      'node_modules/@xaendar/focus/package.json': JSON.stringify({ name: '@xaendar/focus', types: 'index.d.ts' }),
      'node_modules/@xaendar/focus/index.d.ts': 'export type Focus = number;\n'
    }, xaendarPackages);

    expect(xaendarPackages).toEqual(new Set(['@xaendar/theme', '@xaendar/types', '@xaendar/focus']));
  });

  it('tells the packages the declarations the entries lead to import, whatever the import is written like', () => {
    const typePackages = new Set<string>();
    const xaendarPackages = new Set<string>();
    const typed = (name: string) => ({
      [`node_modules/${name}/package.json`]: JSON.stringify({ name, types: 'index.d.ts' }),
      [`node_modules/${name}/index.d.ts`]: 'export type Value = string;\n'
    });
    emitLibrary('type-packages', {
      'src/public-api.ts': 'export * from \'./card/card\';\nexport type { Value } from \'@acme/reexported/deep/path\';\nexport type { Local } from \'#local\';\n',
      'src/card/card.ts': [
        'import type { Value } from \'type-only\';',
        'import type { Value as Inner } from \'inner-only\';',
        'import type { IncomingMessage } from \'node:http\';',
        'import type { EventEmitter } from \'events\';',
        'import type { Legacy } from \'legacy\';',
        'import type { Theme } from \'../types/theme\';',
        'export class Card {',
        '  public value: Value = \'\';',
        '  public request?: IncomingMessage;',
        '  public emitter?: EventEmitter;',
        '  public legacy?: Legacy;',
        '  public theme?: Theme;',
        '  public other(): import(\'import-type\').Value { const inner: Inner = this.value; return inner; }',
        '}',
        ''
      ].join('\n'),
      // Back to the card, which is read once
      'src/types/theme.d.ts': '/// <reference types="node" />\n/// <reference types="referred/client" />\nimport type { Value } from \'by-hand\';\nimport type { Card } from \'../card/card\';\nexport type Theme = Value | Card;\n',
      'src/types/legacy.d.ts': 'declare module \'legacy\' {\n  export type Legacy = number;\n}\ndeclare module \'events\' {\n  export type EventEmitter = number;\n}\n',
      // One of npm for the browsers, which TypeScript reads after the module of Node
      'node_modules/events/package.json': JSON.stringify({ name: 'events', main: 'events.js' }),
      'node_modules/events/events.js': 'module.exports = {};\n',
      // No entry leads to it
      'src/testing/fixture.ts': 'import type { Value } from \'fixture-only\';\nimport type { Router } from \'@xaendar/router\';\nexport const fixture: Value = \'\';\nexport type Fake = Router;\n',
      ...typed('type-only'),
      ...typed('inner-only'),
      ...typed('import-type'),
      ...typed('by-hand'),
      ...typed('fixture-only')
    }, xaendarPackages, typePackages);

    expect(typePackages).toEqual(new Set(['@acme/reexported', 'type-only', '@types/node', 'import-type', 'referred', 'by-hand']));
    expect(xaendarPackages).toEqual(new Set());
  });

  it('tells a package with the name of a module of Node, when no types of Node describe that module', () => {
    const typePackages = new Set<string>();
    emitLibrary('node-name', {
      'src/public-api.ts': 'export type { Bytes } from \'buffer\';\n',
      'node_modules/buffer/package.json': JSON.stringify({ name: 'buffer', types: 'index.d.ts' }),
      'node_modules/buffer/index.d.ts': 'export type Bytes = string;\n'
    }, undefined, typePackages);

    expect(typePackages).toEqual(new Set(['buffer']));
  });

  it('leaves as it is a bundle of declarations', () => {
    const bundle = factory.createBundle([]);
    let transformed: unknown;
    const program = {
      getOptionsDiagnostics: () => [],
      getDeclarationDiagnostics: () => [],
      getSourceFiles: () => [],
      getCompilerOptions: () => ({ outDir: '/out' }),
      emit: (_file: unknown, _write: unknown, _token: unknown, _declarations: unknown, transformers: CustomTransformers) => {
        transformed = (transformers.afterDeclarations![0] as TransformerFactory<Bundle>)({} as TransformationContext)(bundle);
        return { diagnostics: [] };
      }
    } as unknown as Program;

    emitLibraryDeclarations(program, { base: '/lib/src', entries: {} }, new Set());

    expect(transformed).toBe(bundle);
  });

  it('throws on what TypeScript reports emitting them', () => {
    const emitted = { getSourceFiles: () => [], emit: () => ({ diagnostics: [DIAGNOSTIC] }) } as unknown as Program;

    expect(() => emitLibraryDeclarations(emitted, { base: '/lib/src', entries: {} }, new Set())).toThrow('File is not under rootDir.');
  });
});

describe('checkLibraryDeclarations()', () => {
  it('throws on the options and on the declarations TypeScript cannot emit, and passes a library it can', () => {
    const program = (options: unknown[], declarations: unknown[]) => ({ getOptionsDiagnostics: () => options, getDeclarationDiagnostics: () => declarations }) as unknown as Program;

    expect(() => checkLibraryDeclarations(program([DIAGNOSTIC], []))).toThrow('File is not under rootDir.');
    expect(() => checkLibraryDeclarations(program([], [DIAGNOSTIC]))).toThrow('File is not under rootDir.');
    expect(() => checkLibraryDeclarations(program([], []))).not.toThrow();
  });
});
