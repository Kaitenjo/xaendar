import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * Bundles an application calling `loadSignals({ devMode: true })` as the plugin of `@xaendar/build-tools` bundles one,
 * with the flag of the development defined as given, or left undefined as in a page bundled without the plugin.
 */
async function bundle(dev?: boolean): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: dev === undefined ? {} : { __XAENDAR_DEV__: String(dev) },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? `import { loadSignals } from '${entry}'; loadSignals({ devMode: true });` : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

describe('the bundle of @xaendar/signals', () => {
  it('holds nothing of dev mode in a build for production, whatever loadSignals() is given', async () => {
    const code = await bundle(false);

    expect(code).toContain('globalThis.Signal');
    expect(code).not.toMatch(/console|isValidTransition|isDevMode|setDevMode/);
  });

  it('holds dev mode in development and where the plugin does not bundle it', async () => {
    for (const code of [await bundle(true), await bundle()]) {
      expect(code.match(/Error thrown while|Invalid state transition/g)).toHaveLength(7);
      expect(code).toContain('isValidTransition');
    }
  });
});
