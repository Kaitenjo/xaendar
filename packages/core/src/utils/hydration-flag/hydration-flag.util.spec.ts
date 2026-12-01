import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * What the runtime keeps only to hydrate: the adoption of the nodes of the server, the triggers of the hydration and the
 * parsing of the state the server transferred.
 */
const HYDRATION_CODE = ['ClaimNodes', 'claimShadowRoot', 'deferElementHydration', '_parseState'];

/**
 * Evaluates the module again, with the identifier the bundler replaces defined as given.
 */
async function hydrationWith(value: unknown): Promise<boolean> {
  vi.stubGlobal('__XAENDAR_HYDRATION__', value);
  vi.resetModules();
  return (await import('./hydration-flag.util')).HYDRATION;
}

/**
 * Bundles what every application imports from core, as the plugin of `@xaendar/build-tools` does, with the identifier
 * the bundler replaces defined as given, and returns its code without comments, which may name what the code left out.
 */
async function bundleWith(hydration: boolean): Promise<string> {
  const entry = resolve(import.meta.dirname, '../../public-api.ts');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_HYDRATION__: String(hydration) },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? `export { CustomElement, WebComponent } from '${entry}';` : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry' } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
}

describe('HYDRATION', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is on where nothing defines it, as in the tests', async () => {
    expect((await import('./hydration-flag.util')).HYDRATION).toBe(true);
    expect(await hydrationWith(undefined)).toBe(true);
  });

  it('follows the value the plugin defines', async () => {
    expect(await hydrationWith(false)).toBe(false);
    expect(await hydrationWith(true)).toBe(true);
  });

  it('leaves the hydration out of the bundle of an application not rendered on the server', async () => {
    const hydrating = await bundleWith(true);
    const client = await bundleWith(false);
    for (let i = 0; i < HYDRATION_CODE.length; i++) {
      expect(hydrating).toContain(HYDRATION_CODE[i]);
      expect(client).not.toContain(HYDRATION_CODE[i]);
    }
  });
});
