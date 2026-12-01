import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readScopeExport } from './scope-export.utils';

let root: string;
let counter = 0;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-scopes-'));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Writes the module of a scope in a folder of its own and reads its export.
 */
const read = (source: string, exportName = 'legacy') => {
  const file = join(root, `scope-${counter++}`, 'scopes.ts');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
  return { scope: () => readScopeExport(file, exportName), file };
};

const CORE = 'import { createScope as scope } from \'@xaendar/core\';\nimport { AcmeButton, Tip as Tooltip } from \'@acme/v1\';\nimport Badge from \'./badge\';\n';

describe('readScopeExport', () => {
  it('reads the name of the scope and the imports of the classes of its elements and of its directives', () => {
    const { scope, file: nativeFile } = read(`${CORE}class Local {}\nexport const legacy = scope('legacy', { elements: { 'acme-button': AcmeButton, 'acme-badge': Badge, Local }, directives: { tooltip: Tooltip } });`);
    // TypeScript names the files with slashes, also on Windows
    const file = nativeFile.replaceAll('\\', '/');
    const baseDir = dirname(file);

    expect(scope()).toEqual({
      name: 'legacy',
      elements: [
        { key: 'acme-button', imported: 'AcmeButton', local: 'AcmeButton', path: '@acme/v1', baseDir },
        { key: 'acme-badge', imported: 'default', local: 'Badge', path: './badge', baseDir },
        { key: 'Local', imported: 'Local', local: 'Local', path: file, baseDir }
      ],
      directives: [{ key: 'tooltip', imported: 'Tip', local: 'Tooltip', path: '@acme/v1', baseDir }]
    });
  });

  it('reads a scope without options, or without one of them', () => {
    expect(read(`${CORE}export const legacy = scope('legacy');`).scope()).toEqual({ name: 'legacy', elements: [], directives: [] });
    expect(read(`${CORE}export const legacy = scope('legacy', { other: 1, elements: { 'acme-button': AcmeButton } });`).scope()?.directives).toEqual([]);
  });

  it('reads a scope exported by an export list', () => {
    expect(read(`${CORE}const legacy = scope('legacy');\nexport { legacy };`).scope()?.name).toBe('legacy');
  });

  it('reads nothing for an export that is not a scope', () => {
    expect(read(`${CORE}export const legacy = 1;`).scope()).toBeUndefined();
    expect(read(`${CORE}export let legacy;`).scope()).toBeUndefined();
    expect(read('const createScope = (name: string) => name;\nexport const legacy = createScope(\'legacy\');').scope()).toBeUndefined();
    expect(read(`${CORE}export const legacy = factory.scope('legacy');`).scope()).toBeUndefined();
    expect(read(`${CORE}export const legacy = scope('legacy');`, 'other').scope()).toBeUndefined();
    expect(read(`${CORE}const legacy = scope('legacy');`).scope()).toBeUndefined();
  });

  it('rejects a scope the compiler cannot read without running it', () => {
    expect(() => read(`${CORE}const name = 'legacy';\nexport const legacy = scope(name);`).scope()).toThrow('must be named by a string');
    expect(() => read(`${CORE}export const legacy = scope();`).scope()).toThrow('must be named by a string');
    expect(() => read(`${CORE}const options = {};\nexport const legacy = scope('legacy', options);`).scope()).toThrow('The scope "legacy" of');
    expect(() => read(`${CORE}const elements = {};\nexport const legacy = scope('legacy', { elements });`).scope()).toThrow('The elements of the scope "legacy" of');
    expect(() => read(`${CORE}export const legacy = scope('legacy', { elements: { ...others } });`).scope()).toThrow('must be written as \'name\': Class');
    expect(() => read(`${CORE}export const legacy = scope('legacy', { directives: { tip: Tips.Tip } });`).scope()).toThrow('The directives of the scope "legacy"');
    expect(() => read(`${CORE}const key = 'acme-button';\nexport const legacy = scope('legacy', { elements: { [key]: AcmeButton } });`).scope()).toThrow('must be written as \'name\': Class');
  });
});
