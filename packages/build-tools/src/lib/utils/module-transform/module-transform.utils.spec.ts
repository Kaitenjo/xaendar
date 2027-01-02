import { createRegistry, type CompilerExtension, type ExtensionModuleMap, type ExtensionModuleTransformFunction } from '@xaendar/compiler';
import MagicString from 'magic-string';
import * as typescript from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { composeMaps, isTransformableModule, transformModules } from './module-transform.utils';

/**
 * An extension giving a module transform.
 */
function extension(name: string, transformModule: ExtensionModuleTransformFunction): CompilerExtension {
  return { name, apiVersion: 1, transformModule };
}

/**
 * The state of a build giving options to the extensions it lists.
 */
function state(extensions: CompilerExtension[], options?: Record<string, unknown>): Pick<XaendarPluginState, 'extensions' | 'extensionOptions'> {
  return { extensions: { extensions, registry: createRegistry(extensions), fingerprint: '', sources: [] } as unknown as XaendarPluginState['extensions'], extensionOptions: options };
}

/**
 * An extension replacing a text of a module, through `magic-string`, with the map of it.
 */
function replacing(name: string, from: string, to: string): CompilerExtension {
  return extension(name, ({ code, fileName }) => {
    const start = code.indexOf(from);
    if (start === -1) {
      return undefined;
    }

    const result = new MagicString(code);
    result.overwrite(start, start + from.length, to);
    return { code: result.toString(), map: result.generateMap({ source: fileName, includeContent: true, hires: true }) };
  });
}

/**
 * Where, in the original code, the first occurrence of a token of the new code maps to: the line and the column, from 0.
 */
function original(map: ExtensionModuleMap, code: string, token: string): { line: number; column: number } {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let line = 0;
  let originalColumn = 0;
  const lines = map.mappings.split(';').map(group => {
    let column = 0;
    return group.split(',').filter(Boolean).map(segment => {
      const numbers = new Array<number>();
      let value = 0;
      let shift = 0;
      for (const char of segment) {
        const digit = chars.indexOf(char);
        value += (digit & 31) << shift;
        if (digit & 32) {
          shift += 5;
        } else {
          numbers.push(value & 1 ? -(value >> 1) : value >> 1);
          value = 0;
          shift = 0;
        }
      }

      column += numbers[0];
      line += numbers[2];
      originalColumn += numbers[3];
      return { column, line, originalColumn };
    });
  });
  const generated = code.split('\n');
  const row = generated.findIndex(text => text.includes(token));
  const column = generated[row].indexOf(token);
  const segment = lines[row].filter(candidate => candidate.column <= column).pop()!;
  return { line: segment.line, column: segment.originalColumn + (column - segment.column) };
}

describe('isTransformableModule', () => {
  it.each(['/p/a.ts', '/p/a.tsx', '/p/a.mts', '/p/a.cts', '/p/a.js', '/p/a.jsx', '/p/a.mjs', '/p/a.cjs', 'C:/p/a.ts'])('is %s, a module of the project', path => {
    expect(isTransformableModule(path)).toBe(true);
  });

  it.each(['/p/a.xd.component.html', '/p/a.css', '/p/a.json', '/p/a.ts?raw', '\0virtual:a.ts', '/p/node_modules/x/a.js', 'node_modules/x/a.js', '/p/a.tsx.map'])('is not %s', path => {
    expect(isTransformableModule(path)).toBe(false);
  });

  it('is a module of a folder only named like node_modules', () => {
    expect(isTransformableModule('/p/my_node_modules/a.ts')).toBe(true);
  });
});

describe('transformModules', () => {
  it('runs the one of every other extension, giving it no options', () => {
    const transformModule = vi.fn(() => undefined);

    transformModules(state([extension('@xaendar/i18n', transformModule), extension('a', transformModule)]), 'x', '/p/a.ts', vi.fn());

    expect(transformModule).toHaveBeenCalledExactlyOnceWith({ code: 'x', fileName: '/p/a.ts' }, expect.objectContaining({ options: undefined }));
  });

  it('does nothing without an extension having a module transform, nor with the one of @xaendar/i18n without its option', () => {
    const transformModule = vi.fn();
    const warn = vi.fn();

    expect(transformModules(state([extension('@xaendar/i18n', transformModule)]), 'x', '/p/a.ts', warn)).toBeUndefined();
    expect(transformModules(state([extension('@xaendar/i18n', transformModule)], { b: {} }), 'x', '/p/a.ts', warn)).toBeUndefined();
    expect(transformModules({ extensionOptions: { a: {} } }, 'x', '/p/a.ts', warn)).toBeUndefined();
    expect(transformModules(state([{ name: 'a', apiVersion: 1 }], { a: {} }), 'x', '/p/a.ts', warn)).toBeUndefined();
    expect(transformModule).not.toHaveBeenCalled();
  });

  it('does nothing for a module that is not one of the project, the extension never asked', () => {
    const transformModule = vi.fn();

    for (const path of ['/p/a.css', '/p/node_modules/x/a.js', '\0virtual:a.ts', '/p/a.ts?x']) {
      expect(transformModules(state([extension('a', transformModule)], { a: {} }), 'x', path, vi.fn())).toBeUndefined();
    }

    expect(transformModule).not.toHaveBeenCalled();
  });

  it('gives the extension the code, the file, its own options and the TypeScript of the plugin', () => {
    const transformModule = vi.fn(() => undefined);
    const options = { locale: 'it' };

    expect(transformModules(state([extension('a', transformModule)], { a: options }), 'const a = 1;', '/p/a.ts', vi.fn())).toBeUndefined();
    expect(transformModule).toHaveBeenCalledWith({ code: 'const a = 1;', fileName: '/p/a.ts' }, { options, typescript, report: expect.any(Function) });
  });

  it('gives the new code with the map of the extension', () => {
    const result = transformModules(state([replacing('a', 'one', 'two')], { a: {} }), 'const a = "one";\nconst b = 2;', '/p/a.ts', vi.fn())!;

    expect(result.code).toBe('const a = "two";\nconst b = 2;');
    expect(result.map).toMatchObject({ version: 3, sources: ['/p/a.ts'] });
    expect(original(result.map, result.code, 'const b')).toEqual({ line: 1, column: 0 });
  });

  it('gives each extension the code the one before wrote and composes their maps, the extensions without options left out', () => {
    const extensions = [replacing('a', 'one', 'twenty\ntwo'), replacing('b', 'xx', 'yy'), replacing('c', 'three', 'four')];
    const code = 'const a = "one";\nconst b = "xx"; const c = 3;\nconst d = 4;';
    const result = transformModules(state(extensions, { a: {}, c: {}, b: {} }), code, '/p/a.ts', vi.fn())!;

    expect(result.code).toBe('const a = "twenty\ntwo";\nconst b = "yy"; const c = 3;\nconst d = 4;');
    expect(original(result.map, result.code, 'const d')).toEqual({ line: 2, column: 0 });
    expect(original(result.map, result.code, 'const c')).toEqual({ line: 1, column: 16 });
    expect(original(result.map, result.code, 'const b')).toEqual({ line: 1, column: 0 });
    expect(result.map.sources).toEqual(['/p/a.ts']);
  });

  it('gives a map that maps nothing when an extension gives none', () => {
    const noMap = extension('a', ({ code }) => ({ code: code.replace('1', '2') }));

    expect(transformModules(state([replacing('b', 'x', 'y'), noMap], { a: {}, b: {} }), 'const x = 1;', '/p/a.ts', vi.fn())).toEqual({ code: 'const y = 2;', map: { version: 3, sources: [], names: [], mappings: '' } });
    expect(transformModules(state([noMap], { a: {} }), 'const x = 1;', '/p/a.ts', vi.fn())).toEqual({ code: 'const x = 2;', map: { version: 3, sources: [], names: [], mappings: '' } });
  });

  it('shows the warnings of an extension with the file, the line and the code they are about, in the code the extension read', () => {
    const warn = vi.fn();
    const reporting = extension('a', ({ code }, { report }) => {
      report({ message: 'Careful', span: { start: code.indexOf('two'), end: code.indexOf('two') + 3 } });
      return undefined;
    });

    transformModules(state([replacing('b', 'one', 'two'), reporting], { a: {}, b: {} }), 'let a;\nlet b = one;', '/p/a.ts', warn);

    expect(warn).toHaveBeenCalledWith('/p/a.ts\n[Ln 2, Col 9] - Careful\n ---> two');
  });

  it('fails with the file, the line and the code an error of an extension is about, the code it read', () => {
    const failing = extension('a', ({ code }) => {
      throw new Error('Bad msg', { cause: { start: code.indexOf('msg'), end: code.indexOf('msg') + 3 } });
    });

    expect(() => transformModules(state([replacing('b', 'one', 'two'), failing], { a: {}, b: {} }), 'let a;\nlet b = one + msg;', '/p/a.ts', vi.fn())).toThrow('/p/a.ts\n[Ln 2, Col 15] - Bad msg\n ---> msg');
  });

  it('fails with the file and the message of an error that tells nothing of where, whatever was thrown', () => {
    const throws = (thrown: unknown) => () => transformModules(state([extension('a', () => { throw thrown; })], { a: {} }), 'x', '/p/a.ts', vi.fn());

    expect(throws(new Error('Plain'))).toThrow('/p/a.ts\nPlain');
    expect(throws(new Error('Wrong cause', { cause: 'text' }))).toThrow('/p/a.ts\nWrong cause');
    expect(throws(new Error('Wrong cause', { cause: null }))).toThrow('/p/a.ts\nWrong cause');
    expect(throws(new Error('Half a span', { cause: { start: 1 } }))).toThrow('/p/a.ts\nHalf a span');
    expect(throws(new Error('Half a span', { cause: { start: 1, end: 'x' } }))).toThrow('/p/a.ts\nHalf a span');
    expect(throws('a text')).toThrow('/p/a.ts\na text');
  });
});

describe('composeMaps', () => {
  it('is the map of a single rewrite', () => {
    const result = new MagicString('a');
    result.overwrite(0, 1, 'b');
    const map = result.generateMap({ source: 'a.ts' });

    expect(composeMaps([map])).toBe(map);
  });

  it('is a map that maps nothing when a rewrite gave none, or there is none', () => {
    const result = new MagicString('a');
    const map = result.generateMap({ source: 'a.ts' });

    expect(composeMaps([map, undefined])).toEqual({ version: 3, sources: [], names: [], mappings: '' });
    expect(composeMaps([undefined])).toEqual({ version: 3, sources: [], names: [], mappings: '' });
  });
});
