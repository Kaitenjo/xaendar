import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sharesTypescript, shareTypescript, writeTypescriptEntry } from './shared-typescript.ts';

/**
 * The folder of the test, deleted after it.
 */
let root: string;

/**
 * Writes a file of the test.
 *
 * @param path - Its path, from the folder of the test.
 * @param text - Its text.
 */
function write(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-shared-typescript-')));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('sharesTypescript()', () => {
  it('is for the packages using TypeScript and the compiler', () => {
    expect(sharesTypescript({ dependencies: { '@xaendar/compiler': '1.0.0', typescript: '^6.0.3' } })).toBe(true);
    expect(sharesTypescript({ dependencies: { typescript: '^6.0.3' } })).toBe(false);
    expect(sharesTypescript({ dependencies: { '@xaendar/compiler': '1.0.0' } })).toBe(false);
    expect(sharesTypescript({})).toBe(false);
  });
});

describe('shareTypescript()', () => {
  it('imports the TypeScript of the compiler in the modules and in the declarations, which depend on it no more', () => {
    write('cli.js', 'import{SyntaxKind as a}from"typescript";import*as t from"typescript";import{b}from"typescript-eslint";const c="import { d } from \'./typescript\'";const e=import("typescript");');
    write('cli.d.ts', 'import { Node } from \'typescript\';\nexport declare const node: import(\'typescript\').Node;\n');
    const dependencies = shareTypescript({ dependencies: { '@xaendar/compiler': '1.0.0', typescript: '^6.0.3', vite: '^8.0.0' } }, root);

    expect(dependencies).toEqual({ '@xaendar/compiler': '1.0.0', vite: '^8.0.0' });
    expect(readFileSync(join(root, 'cli.js'), 'utf-8')).toBe('import{SyntaxKind as a}from"@xaendar/compiler/typescript";import*as t from"@xaendar/compiler/typescript";import{b}from"typescript-eslint";const c="import { d } from \'./typescript\'";const e=import("@xaendar/compiler/typescript");');
    expect(readFileSync(join(root, 'cli.d.ts'), 'utf-8')).toBe('import { Node } from \'@xaendar/compiler/typescript\';\nexport declare const node: import(\'@xaendar/compiler/typescript\').Node;\n');
  });
});

describe('writeTypescriptEntry()', () => {
  it('gives a module TypeScript by its names, as TypeScript does', async () => {
    write('node_modules/typescript/package.json', '{ "name": "typescript", "main": "typescript.js" }');
    write('node_modules/typescript/typescript.js', 'exports.SyntaxKind = { ImportDeclaration: 1 };\n');
    expect(writeTypescriptEntry(root)).toEqual({ './typescript': { types: './dist/typescript.d.cts', default: './dist/typescript.cjs' } });
    const { SyntaxKind } = await import(/* @vite-ignore */ pathToFileURL(join(root, 'typescript.cjs')).href);

    expect(SyntaxKind).toBe(createRequire(join(root, 'package.json'))('typescript').SyntaxKind);
    expect(readFileSync(join(root, 'typescript.d.cts'), 'utf-8')).toBe('import typescript = require(\'typescript\');\nexport = typescript;\n');
  });
});
