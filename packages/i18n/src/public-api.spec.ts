import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * Bundles a module importing the given code of the package as the plugin of `@xaendar/build-tools` bundles an
 * application (for the browser, unless told), without comments, which may name what the code left out.
 */
async function bundle(code: string, server = false): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_SERVER__: String(server), __XAENDAR_HYDRATION__: 'true', __XAENDAR_DEV__: 'false' },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? code.replaceAll('@xaendar/i18n', entry) : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

describe('the bundle of @xaendar/i18n', () => {
  it('holds only the formatters an application imports', async () => {
    const code = await bundle(`import { formatNumber } from '@xaendar/i18n'; console.log(formatNumber(1));`);

    expect(code).toContain('Intl.NumberFormat');
    for (const unused of ['Intl.DateTimeFormat', 'Intl.RelativeTimeFormat', 'Intl.ListFormat', 'Intl.PluralRules']) {
      expect(code).not.toContain(unused);
    }
  });

  it('holds no msg until it is imported, and no locale code with it', async () => {
    const unused = await bundle(`import { formatNumber } from '@xaendar/i18n'; console.log(formatNumber(1));`);
    const used = await bundle(`import { msg } from '@xaendar/i18n'; console.log(msg\`Hello, \${1}!\`);`);

    expect(unused).not.toContain('strings.raw');
    expect(used).toContain('strings.raw');
    expect(used).not.toContain('getCanonicalLocales');
    expect(used).not.toContain('Intl.');
  });

  it('holds the categories of the numbers with a msgPlural, never with a msg', async () => {
    const plural = await bundle(`import { msgPlural } from '@xaendar/i18n'; console.log(msgPlural(1, { other: 'x' }));`);

    expect(plural).toContain('Intl.PluralRules');
    expect(plural).not.toMatch(/strings\.raw|LOADED_CATALOGS/);
  });

  it('holds no locale until a formatter or the signal is used', async () => {
    const code = await bundle(`import {} from '@xaendar/i18n'; console.log(1);`);

    expect(code).not.toContain('getCanonicalLocales');
  });
});

describe('the main entry of @xaendar/i18n', () => {
  it('imports nothing of the compiler, which only the entry for Node needs', async () => {
    const code = await bundle(`import { formatNumber, locale, setLocale, formatDate } from '@xaendar/i18n'; console.log(formatNumber(1), locale(), setLocale, formatDate);`);

    expect(code).not.toContain('@xaendar/compiler');
    expect(code).not.toContain('extractMessages');
    expect(code).not.toContain('defineExtension');
  });

  it('has no file of the sources of the compiler entry among the modules it reaches', () => {
    const imports = /from\s+['"]([^'"]+)['"]/g;
    const reached = new Set<string>();
    const visit = (file: string): void => {
      if (reached.has(file)) {
        return;
      }

      reached.add(file);
      for (const [, specifier] of readFileSync(file, 'utf-8').matchAll(imports)) {
        if (specifier.startsWith('.')) {
          visit(`${resolve(file, '..', specifier)}.ts`);
        } else {
          expect(specifier).not.toMatch(/^@xaendar\/(compiler|i18n\/compiler)/);
        }
      }
    };

    visit(resolve(import.meta.dirname, 'public-api.ts'));

    const compiler = resolve(import.meta.dirname, 'compiler');
    expect([...reached].some(file => file.startsWith(compiler))).toBe(false);
    expect(reached.size).toBeGreaterThan(5);
  });
});

describe('the bundle of an application holding every locale', () => {
  it('holds nothing of the catalogs for one using only the formatters, or built for one locale', async () => {
    const formatters = await bundle(`import { formatNumber, locale, setLocale } from '@xaendar/i18n'; console.log(formatNumber(1), locale(), setLocale('it'));`);

    for (const unused of ['_translate', '_messageParts', '_messageText', '_choiceParts', '_partText', 'NO_PARTS', 'LOADED_CATALOGS', 'startI18n', 'sourceLocale', 'documentElement.dir', 'xaendar.locale']) {
      expect(formatters).not.toContain(unused);
    }
  });

  it('holds the lookups its code calls, and no parser of the format of the catalogs', async () => {
    const code = await bundle(`import { startI18n, _translate } from '@xaendar/i18n'; startI18n({ sourceLocale: 'en', locales: {} }).then(() => console.log(_translate('a', 'A')));`);

    expect(code).toContain('LOADED_CATALOGS');
    expect(code).not.toContain('_messageText');
    expect(code).not.toContain('MessageSyntaxError');
    // The locale of a request is only for the server
    expect(code).not.toContain('xaendar.locale');
  });

  it('holds the categories of the numbers only when a message has a plural or a select', async () => {
    const start = 'startI18n({ sourceLocale: \'en\', locales: {} });';
    const elements = await bundle(`import { startI18n, _translate, _messageParts, _contentParts, _partText } from '@xaendar/i18n'; ${start} console.log(_translate, _messageParts, _contentParts, _partText);`);
    const texts = await bundle(`import { startI18n, _messageText } from '@xaendar/i18n'; ${start} console.log(_messageText);`);
    const plurals = await bundle(`import { startI18n, _translateChoice } from '@xaendar/i18n'; ${start} console.log(_translateChoice);`);

    expect(elements).toContain('JSON.parse');
    expect(elements).not.toContain('Intl.PluralRules');
    expect(texts).not.toMatch(/JSON\.parse|Intl\.PluralRules/);
    expect(plurals).toContain('Intl.PluralRules');
    // The parts are for the messages holding elements
    expect(plurals).not.toContain('JSON.parse');
  });

  it('holds the locale of a request in the one of the server', async () => {
    const code = await bundle(`import { locale } from '@xaendar/i18n'; console.log(locale());`, true);

    expect(code).toContain('xaendar.locale');
  });
});
