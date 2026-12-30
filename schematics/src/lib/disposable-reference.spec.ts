import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { referenceDisposable } from './disposable-reference.js';

const REFERENCE = '/// <reference lib="esnext.disposable" />\n';
let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'xaendar-disposable-'));
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

/**
 * Writes a file of the package, then gives what it holds once the declarations are completed.
 */
function complete(name: string, content: string): string {
  mkdirSync(join(folder, 'nested'), { recursive: true });
  writeFileSync(join(folder, name), content);
  referenceDisposable(folder);
  return readFileSync(join(folder, name), 'utf-8');
}

describe('referenceDisposable', () => {
  it.each([
    'export type Injector = Disposable & {};\n',
    'export declare class Store { [Symbol.dispose](): void; }\n',
    'export type Closing = AsyncDisposable;\n'
  ])('loads the types of %j', content => {
    expect(complete('index.d.ts', content)).toBe(REFERENCE + content);
    expect(complete('nested/index.d.ts', content)).toBe(REFERENCE + content);
  });

  it('writes the directive once', () => {
    const content = `${REFERENCE}export type Injector = Disposable;\n`;
    expect(complete('index.d.ts', content)).toBe(content);
  });

  it('leaves the declarations naming none of them, and the modules', () => {
    expect(complete('index.d.ts', 'export type Name = string;\n')).toBe('export type Name = string;\n');
    expect(complete('index.js', 'value[Symbol.dispose]();\n')).toBe('value[Symbol.dispose]();\n');
  });
});
