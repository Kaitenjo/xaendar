import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractI18nCommand } from './extract-i18n.command';

/**
 * Temporary folder holding the fixture project.
 */
let root: string;

/**
 * The project: a component and a module with messages, the package of the messages installed, an Italian catalog.
 */
const FILES: Record<string, string> = {
  'xaendar.json': JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' }, missing: 'error' } }),
  'package.json': JSON.stringify({ name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } }),
  'tsconfig.json': JSON.stringify({ include: ['src/**/*.ts'] }),
  'node_modules/@xaendar/i18n/package.json': JSON.stringify({ name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } }),
  'node_modules/@xaendar/i18n/compiler.js': 'export * from \'@xaendar/i18n/compiler\';\nexport { default } from \'@xaendar/i18n/compiler\';\n',
  'src/home.xd.component.ts': 'import { WebComponent } from \'@xaendar/core\';\n\n@WebComponent({ selector: \'app-home\', templateUrl: \'./home.xd.component.html\' })\nexport class Home {}\n',
  'src/home.xd.component.html': '<h1 i18n="@@title">Hello</h1>\n',
  'src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const bye = msg({ id: \'bye\' })`Bye`;\n',
  'locale/messages.it.json': '{\n  "title": "Ciao"\n}\n'
};

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-extract-command-')));
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, content);
  }
});

beforeEach(() => {
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  process.exitCode = undefined;
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('extractI18nCommand()', () => {
  it('registers the "extract-i18n" command with its options', () => {
    const command = extractI18nCommand();

    expect(command.name()).toBe('extract-i18n');
    expect(command.options.map(({ long }) => long)).toEqual(['--format', '--check', '--clean']);
    expect(command.options[0].defaultValue).toBe('json');
    expect(command.options[0].argChoices).toEqual(['json', 'xliff']);
  });

  it('fails with --check while the catalogs are not the extraction, writing nothing, then succeeds once they are', async () => {
    await extractI18nCommand().parseAsync(['--check'], { from: 'user' });

    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenCalledWith('locale/messages.en.json: error: Out of date: run xd extract-i18n to update it');
    expect(console.error).toHaveBeenCalledWith('locale/messages.it.json: error: No translation of "bye": Bye');
    expect(existsSync(`${root}/locale/messages.en.json`)).toBe(false);
    process.exitCode = undefined;

    writeFileSync(`${root}/locale/messages.it.json`, '{\n  "bye": "Ciao",\n  "title": "Ciao"\n}\n');
    await extractI18nCommand().parseAsync([], { from: 'user' });

    expect(process.exitCode).toBeUndefined();
    expect(readFileSync(`${root}/locale/messages.en.json`, 'utf-8')).toBe('{\n  "bye": "Bye",\n  "title": "Hello"\n}\n');
    await extractI18nCommand().parseAsync(['--check', '--clean', '--format', 'xliff'], { from: 'user' });
    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenLastCalledWith('✖  1 error');
    process.exitCode = undefined;
    await extractI18nCommand().parseAsync(['--format', 'xliff'], { from: 'user' });
    await extractI18nCommand().parseAsync(['--check', '--clean', '--format', 'xliff'], { from: 'user' });
    expect(process.exitCode).toBeUndefined();
  });
});
