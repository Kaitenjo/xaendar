/*
  The example of the guide "Internationalization" of the documentation site, whose files the page shows
  (`src/docs/src/snippets/tools/internationalization`): the project below is made of them, so that the catalogs, the output of
  the commands and the translated templates the page shows are the ones the tools write and read.
*/
import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { compileWith } from '@xaendar/compiler/testing';
import * as tools from '@xaendar/i18n/compiler';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { findI18nConfigProblem, resolveI18nConfig } from '../utils/i18n-config/i18n-config.utils';
import { extractI18n } from '../utils/i18n-extract/i18n-extract.utils';

const SNIPPETS = join(import.meta.dirname, '../../../../src/docs/src/snippets/tools/internationalization');
const COMPONENT = (name: string) => `import { WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: 'app-${name}', templateUrl: './${name}.xd.component.html' })\nexport class ${name[0].toUpperCase()}${name.slice(1)} {}\n`;

let root: string;
let count = 0;
let lines: string[];
let spies: MockInstance[];

/**
 * Reads a file of the example.
 */
function snippet(name: string): string {
  return readFileSync(join(SNIPPETS, name), 'utf-8');
}

/**
 * Creates the project of the example, with the catalog of Italian the example shows less the ids given.
 */
function createProject(withoutTranslations: readonly string[] = [], replaced: Record<string, string> = {}): string {
  const dir = `${root}/project-${count++}`;
  const italian = Object.fromEntries(Object.entries(JSON.parse(snippet('messages.it.json')) as Record<string, string>).filter(([id]) => !withoutTranslations.includes(id)).map(([id, text]) => [id, replaced[id] ?? text]));
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } }),
    'tsconfig.json': JSON.stringify({ include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/i18n/package.json': JSON.stringify({ name: '@xaendar/i18n', xaendar: { compilerExtension: './compiler.js' } }),
    'node_modules/@xaendar/i18n/compiler.js': 'export * from \'@xaendar/i18n/compiler\';\nexport { default } from \'@xaendar/i18n/compiler\';\n',
    'src/home.xd.component.ts': COMPONENT('home'),
    'src/cart.xd.component.ts': COMPONENT('cart'),
    'src/home.xd.component.html': snippet('home.html'),
    'src/cart.xd.component.html': snippet('cart.html'),
    'src/messages.ts': snippet('messages.ts'),
    'locale/messages.it.json': `${JSON.stringify(italian, null, 2)}\n`
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, content);
  }

  return dir;
}

/**
 * Runs `xd extract-i18n` on a project and returns what it printed, as the page shows it.
 */
async function extract(dir: string, format: 'json' | 'xliff' = 'json'): Promise<string> {
  lines = [];
  await extractI18n(resolveI18nConfig({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } }, dir), {}, { format, check: false, clean: false }, tools);
  return `$ xd extract-i18n${format === 'xliff' ? ' --format xliff' : ''}\n${lines.join('\n')}\n`;
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-i18n-guide-')));
});

beforeEach(() => {
  spies = (['log', 'warn', 'error'] as const).map(method => vi.spyOn(console, method).mockImplementation((line: string) => {
    lines.push(line);
  }));
});

afterEach(() => {
  clearCompilerExtensionsCache();
  spies.forEach(spy => spy.mockRestore());
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the Internationalization guide', () => {
  it('shows the catalog xd extract-i18n writes and the output it prints', async () => {
    const dir = createProject();

    expect(await extract(dir)).toBe(snippet('extract-output.txt'));
    expect(readFileSync(`${dir}/locale/messages.en.json`, 'utf-8')).toBe(snippet('messages.en.json'));
  });

  it('shows the warnings of the messages with no translation', async () => {
    const dir = createProject(['23vgz0d1u9z', 'form.saved']);

    expect(await extract(dir)).toBe(snippet('extract-missing-output.txt'));
  });

  it('shows the error of a translation that writes a placeholder the message does not have', async () => {
    const dir = createProject([], { 'home.title': 'Ciao, {nome}!' });

    expect(await extract(dir)).toBe(snippet('extract-invalid-output.txt'));
  });

  it('gives the translators an XLIFF file that holds the translations of the catalog', async () => {
    const dir = createProject();
    await extract(dir, 'xliff');
    const { units, targetLocale } = tools.fromXliff(readFileSync(`${dir}/locale/messages.it.xlf`, 'utf-8'));

    expect(targetLocale).toBe('it');
    expect(Object.fromEntries(units.map(({ id, target }) => [id, target]))).toEqual(JSON.parse(snippet('messages.it.json')));
  });

  it('translates the templates the page shows into the language of the catalog, which the build writes', async () => {
    const catalog = JSON.parse(snippet('messages.it.json')) as Record<string, string>;
    const options = { '@xaendar/i18n': { locale: 'it', catalog, missing: 'error' } };
    const home = await compileWith([tools.i18nExtension], snippet('home.html'), { extensionOptions: options });
    const cart = await compileWith([tools.i18nExtension], snippet('cart.html'), { extensionOptions: options });

    expect(home.client).toContain('Ciao, ');
    expect(home.client).toContain('termini');
    expect(home.client).not.toContain('Hello');
    expect(cart.client).toContain('Il carrello è vuoto');
    expect(cart.client).toContain('Risulta online');
    expect(cart.client).not.toContain('Your cart');
  });

  it('reads the list of catalogs of a variant', () => {
    const { i18n } = JSON.parse(snippet('variants-xaendar.json')) as { i18n: Parameters<typeof resolveI18nConfig>[0] };

    expect(findI18nConfigProblem(i18n, root)).toBeUndefined();
    expect(resolveI18nConfig(i18n, root).locales['pt-BR']).toHaveLength(2);
  });

  it.each([['formatters.html', 'formatCurrency'], ['relative-date.html', 'formatRelativeDate']])('compiles the formatters of the page (%s)', async (file, formatter) => {
    const { client, diagnostics } = await compileWith([tools.i18nExtension], snippet(file));

    expect(client).toContain(formatter);
    expect(diagnostics.filter(({ message }) => message.startsWith('[Lexer]') || message.startsWith('[Parser]'))).toEqual([]);
  });
});
