import * as tools from '@xaendar/i18n/compiler';
import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { importI18nCommand } from './import-i18n.command';

/**
 * Temporary folder holding the fixture project.
 */
let root: string;

const FILES: Record<string, string> = {
  'xaendar.json': JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } }),
  'package.json': JSON.stringify({ name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } }),
  'node_modules/@xaendar/i18n/package.json': JSON.stringify({ name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } }),
  'node_modules/@xaendar/i18n/compiler.js': 'export * from \'@xaendar/i18n/compiler\';\nexport { default } from \'@xaendar/i18n/compiler\';\n',
  'locale/messages.en.json': '{\n  "bye": "Bye"\n}\n',
  'translations/it.xlf': tools.toXliff([{ id: 'bye', source: 'Bye', target: 'Ciao' }], { sourceLocale: 'en', targetLocale: 'it' })
};

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-import-command-')));
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, content);
  }
});

beforeEach(() => {
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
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

describe('importI18nCommand()', () => {
  it('registers the "import-i18n" command with its files and its option', () => {
    const command = importI18nCommand();

    expect(command.name()).toBe('import-i18n');
    expect(command.registeredArguments.map(argument => ({ name: argument.name(), required: argument.required, variadic: argument.variadic }))).toEqual([{ name: 'files', required: true, variadic: true }]);
    expect(command.options.map(({ long }) => long)).toEqual(['--locale']);
  });

  it('imports the files, given relative to the folder the command was run from', async () => {
    await importI18nCommand().parseAsync(['translations/it.xlf'], { from: 'user' });

    expect(readFileSync(`${root}/locale/messages.it.json`, 'utf-8')).toBe('{\n  "bye": "Ciao"\n}\n');
    expect(console.log).toHaveBeenCalledWith('Imported 1 translations into locale/messages.it.json');
    expect(process.exitCode).toBeUndefined();
  });

  it('fails for a language that is not the project\'s, and takes --locale', async () => {
    writeFileSync(`${root}/translations/xx.xlf`, tools.toXliff([{ id: 'bye', source: 'Bye', target: 'Salut' }], { sourceLocale: 'en', targetLocale: 'xx' }));

    await importI18nCommand().parseAsync(['translations/xx.xlf'], { from: 'user' });
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
    await importI18nCommand().parseAsync(['translations/xx.xlf', '--locale', 'it'], { from: 'user' });

    expect(process.exitCode).toBeUndefined();
    expect(readFileSync(`${root}/locale/messages.it.json`, 'utf-8')).toBe('{\n  "bye": "Salut"\n}\n');
  });
});
