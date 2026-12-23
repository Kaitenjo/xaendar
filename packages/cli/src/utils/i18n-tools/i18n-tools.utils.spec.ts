import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { I18nCommandError, loadI18nTools } from './i18n-tools.utils';

/**
 * Temporary folder holding the fixture projects.
 */
let root: string;

/**
 * Writes some files under the temporary folder, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary folder.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-i18n-tools-')));
  write({
    'app/package.json': { name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'app/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } },
    'app/node_modules/@xaendar/i18n/compiler.js': 'export const extractMessages = () => [];\nexport default {};\n',
    'bare/package.json': { name: 'bare' },
    'wrong-path/package.json': { name: 'wrong-path', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'wrong-path/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', xaendar: { compilerExtension: '../outside.js' } },
    'broken/package.json': { name: 'broken', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'broken/node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', xaendar: { compilerExtension: './compiler.js' } },
    'broken/node_modules/@xaendar/i18n/compiler.js': 'throw new Error(\'cannot start\');\n'
  });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('loadI18nTools()', () => {
  it('imports the module the package of the project declares for its extension', async () => {
    const tools = await loadI18nTools(`${root}/app`);

    expect(Object.keys(tools).sort()).toEqual(['default', 'extractMessages']);
  });

  it('tells a project that does not install the package to install it', async () => {
    const error = await loadI18nTools(`${root}/bare`).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(I18nCommandError);
    expect((error as Error).message).toBe('@xaendar/i18n is not installed in this project: the messages are extracted with it. Install it with "npm install @xaendar/i18n".');
  });

  it('fails when the package declares a module that is not one of its files', async () => {
    await expect(loadI18nTools(`${root}/wrong-path`)).rejects.toThrow(/^Cannot read @xaendar\/i18n: The compiler extension of @xaendar\/i18n, \.\.\/outside\.js, is not a file of the package/);
  });

  it('fails when its module cannot be imported', async () => {
    const error = await loadI18nTools(`${root}/broken`).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(I18nCommandError);
    expect((error as Error).message).toContain('Cannot load @xaendar/i18n, ');
    expect((error as Error).message).toContain('cannot start');
  });
});
