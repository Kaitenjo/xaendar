import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * Bundles a module importing the given code of the package as the plugin of `@xaendar/build-tools` bundles an
 * application, without comments, which may name what the code left out.
 */
async function bundle(code: string): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_SERVER__: 'false', __XAENDAR_HYDRATION__: 'true', __XAENDAR_DEV__: 'false' },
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

    expect([...reached].some(file => file.includes('/compiler/'))).toBe(false);
    expect(reached.size).toBeGreaterThan(5);
  });
});
