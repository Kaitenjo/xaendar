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

  it('holds no locale until a formatter or the signal is used', async () => {
    const code = await bundle(`import {} from '@xaendar/i18n'; console.log(1);`);

    expect(code).not.toContain('getCanonicalLocales');
  });
});
