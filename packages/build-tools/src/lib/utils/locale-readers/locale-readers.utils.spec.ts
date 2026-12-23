import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../path/path.utils';
import { createLocaleReader, describeLocaleRead } from './locale-readers.utils';

/**
 * The folder of the modules.
 */
let root: string;

/**
 * Reads the files of the project, telling which ones.
 */
const readFile = vi.fn((path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf-8');
  } catch {
    return undefined;
  }
});

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-locale-readers-'))));
  const files = {
    'named.ts': 'import { type FormatOptions, formatDate as date } from \'@xaendar/i18n\';',
    'namespace.ts': 'import * as i18n from \'@xaendar/i18n\';',
    'exported.ts': 'export { msg } from \'@xaendar/i18n\';',
    'writer.ts': 'import { setLocale, startI18n } from \'@xaendar/i18n\';',
    'types.ts': 'import type { FormatOptions } from \'@xaendar/i18n\';\nimport type { Named } from \'./named\';',
    'cycle-a.ts': 'import { b } from \'./cycle-b\';',
    'cycle-b.ts': 'import { a } from \'./cycle-a\';\nimport { x } from \'./writer\';',
    'far.ts': 'import { a } from \'./near\';',
    'near.ts': 'import { b } from \'./types\';\nimport { c } from \'./missing\';\nimport { d } from \'./exported\';',
    'outside.ts': 'import { a } from \'lib\';\nimport { b } from \'./declared\';',
    'declared.d.ts': 'export { msg } from \'@xaendar/i18n\';',
    'node_modules/lib/index.d.ts': 'export { msg } from \'@xaendar/i18n\';'
  };
  mkdirSync(join(root, 'node_modules/lib'), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    writeFileSync(join(root, path), content);
  }
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('createLocaleReader()', () => {
  const read = createLocaleReader(readFile, { module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler });
  const reads = (name: string): string => `reads the locale of the application, through ${name} of @xaendar/i18n`;

  it('tells what a module imports of @xaendar/i18n that follows the locale', () => {
    expect(read(`${root}/named.ts`)).toBe(reads('formatDate'));
    expect(read(`${root}/namespace.ts`)).toBe(reads('its exports'));
    expect(read(`${root}/exported.ts`)).toBe(reads('its exports'));
    expect(read(`${root}/writer.ts`)).toBeUndefined();
    expect(read(`${root}/types.ts`)).toBeUndefined();
    expect(read(`${root}/none.ts`)).toBeUndefined();
  });

  it('follows the modules of the project it imports, once each, none of a package', () => {
    readFile.mockClear();

    expect(read(`${root}/far.ts`)).toBe(reads('its exports'));
    expect(read(`${root}/far.ts`)).toBe(reads('its exports'));
    expect(read(`${root}/cycle-a.ts`)).toBeUndefined();
    expect(read(`${root}/outside.ts`)).toBeUndefined();
    expect(readFile.mock.calls.map(([path]) => path.slice(root.length))).toEqual(['/far.ts', '/near.ts', '/cycle-a.ts', '/cycle-b.ts', '/outside.ts']);
  });
});

describe('describeLocaleRead()', () => {
  it('names the first one reading the locale, none for what only changes it', () => {
    expect(describeLocaleRead(['setLocale', 'locale'])).toBe('reads the locale of the application, through locale of @xaendar/i18n');
    expect(describeLocaleRead(['setLocale'])).toBeUndefined();
  });
});
