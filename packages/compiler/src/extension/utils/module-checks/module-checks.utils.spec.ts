import * as typescript from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompilerExtension } from '../../types/compiler-extension.type';
import type { ExtensionModuleCheckFunction } from '../../types/extension-module-check-function.type';
import { createRegistry } from '../create-registry/create-registry.utils';
import { checkModuleWithExtensions } from './module-checks.utils';

const createSourceFile = vi.fn(typescript.createSourceFile);
const host = { ...typescript, createSourceFile } as typeof typescript;
const module = { code: 'import { route } from "@acme/links";\nroute();', fileName: '/src/app.ts' };
const extension = (name: string, checkModule: ExtensionModuleCheckFunction, checkModuleImports?: string[]): CompilerExtension => ({ name, apiVersion: 1, checkModule, checkModuleImports });

afterEach(() => {
  createSourceFile.mockClear();
});

describe('checkModuleWithExtensions', () => {
  it('gives the problems of the extensions, in their order, parsing the module once', () => {
    const registry = createRegistry([
      extension('a', (checked, { sourceFile, report }) => report({ message: checked.fileName, span: { start: sourceFile.statements[1].getStart(), end: sourceFile.end }, severity: 'error' })),
      extension('b', (_module, { sourceFile, typescript: given, report }) => report({ message: String(given === host && sourceFile.statements.length), span: { start: 0, end: 1 }, severity: 'warning' }), ['@acme/other', '@acme/links'])
    ]);

    expect(checkModuleWithExtensions(module, registry, host, vi.fn())).toEqual([
      { extension: 'a', message: '/src/app.ts', span: { start: 37, end: 45 }, severity: 'error' },
      { extension: 'b', message: '2', span: { start: 0, end: 1 }, severity: 'warning' }
    ]);
    expect(createSourceFile).toHaveBeenCalledOnce();
  });

  it('parses nothing for an extension reading only the text, nor when the tool has parsed the module', () => {
    const read = vi.fn<ExtensionModuleCheckFunction>((_module, { sourceFile }) => void sourceFile);
    const sourceFile = typescript.createSourceFile('/src/app.ts', module.code, typescript.ScriptTarget.Latest, true);

    expect(checkModuleWithExtensions(module, createRegistry([extension('a', () => undefined)]), host, vi.fn())).toEqual([]);
    expect(checkModuleWithExtensions(module, createRegistry([extension('a', read)]), host, vi.fn(), sourceFile)).toEqual([]);
    expect(read).toHaveBeenCalledOnce();
    expect(createSourceFile).not.toHaveBeenCalled();
  });

  it('asks nothing of an extension caring about modules the file does not import', () => {
    const checkModule = vi.fn();
    const registry = createRegistry([extension('a', checkModule, ['@acme/link', 'route'])]);

    expect(checkModuleWithExtensions(module, registry, host, vi.fn())).toBeUndefined();
    expect(checkModuleWithExtensions(module, createRegistry([]), host, vi.fn())).toBeUndefined();
    expect(checkModuleWithExtensions({ ...module, code: 'import \'@acme/link\';' }, registry, host, vi.fn())).toEqual([]);
    expect(checkModule).toHaveBeenCalledOnce();
  });

  it('tells what a check throws and goes on with the others', () => {
    const error = new Error('broken');
    const onError = vi.fn();
    const registry = createRegistry([extension('a', () => { throw error; }), extension('b', (_module, { report }) => report({ message: 'found', span: { start: 0, end: 1 }, severity: 'warning' }))]);

    expect(checkModuleWithExtensions(module, registry, host, onError)).toHaveLength(1);
    expect(onError).toHaveBeenCalledExactlyOnceWith(error, 'a', 'checkModule');
  });
});
