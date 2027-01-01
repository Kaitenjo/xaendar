import { build as buildWithEsbuild } from 'esbuild';
import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * Bundles the given exports as the plugin of `@xaendar/build-tools` bundles an application, with the flags of the
 * hydration and of the development defined as given, without comments, which may name what the code left out.
 */
async function bundle(exports: string[], hydration = false, dev = false): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_HYDRATION__: String(hydration), __XAENDAR_DEV__: String(dev) },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? `export { ${exports.join(', ')} } from '${entry}';` : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', preserveEntrySignatures: 'strict', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

/**
 * Bundles the given exports with esbuild, as the Angular CLI and tsup do: it drops a call marked as pure
 * only when its arguments are pure too.
 */
async function bundleWithEsbuild(exports: string[]): Promise<string> {
  const { outputFiles } = await buildWithEsbuild({
    stdin: { contents: `export { ${exports.join(', ')} } from './public-api';`, resolveDir: import.meta.dirname },
    bundle: true,
    format: 'esm',
    write: false
  });
  return outputFiles[0].text;
}

/**
 * Tells which of the given names a bundle holds.
 */
function found(code: string, names: string[]): string[] {
  return names.filter(name => code.includes(name));
}

describe('the bundle of @xaendar/reactivity', () => {
  it('leaves the effects and the resources out of an application creating none', async () => {
    const code = ['EffectNode', 'RESOURCE_PROTOTYPE', 'ResourceNode', 'COMPUTED_PROTOTYPE'];
    expect(found(await bundle(['signal', 'untracked']), code)).toEqual([]);
    expect(found(await bundle(['signal', 'computed', 'effect']), code)).toEqual(['EffectNode', 'COMPUTED_PROTOTYPE']);
    expect(found(await bundle(['resource']), code)).toEqual(['EffectNode', 'RESOURCE_PROTOTYPE', 'ResourceNode']);
    expect(found(await bundle(['until']), code)).toEqual(['EffectNode']);
  });

  it('leaves the signals and the resources an application does not create out of a bundle of esbuild', async () => {
    const code = ['SIGNAL_PROTOTYPE', 'COMPUTED_PROTOTYPE', 'WRITABLE_COMPUTED_PROTOTYPE', 'RESOURCE_PROTOTYPE'];
    expect(found(await bundleWithEsbuild(['untracked']), code)).toEqual([]);
    expect(found(await bundleWithEsbuild(['signal']), code)).toEqual(['SIGNAL_PROTOTYPE']);
    expect(found(await bundleWithEsbuild(['computed']), code)).toEqual(['COMPUTED_PROTOTYPE']);
    expect(found(await bundleWithEsbuild(['resource']), code)).toEqual(['RESOURCE_PROTOTYPE']);
  });

  it('leaves the computed signals that can be set out of an application setting none', async () => {
    const code = ['COMPUTED_PROTOTYPE', 'WRITABLE_COMPUTED_PROTOTYPE', 'WritableNode'];
    expect(found(await bundle(['signal', 'computed', 'effect', 'resource', 'debounced']), code)).toEqual(['COMPUTED_PROTOTYPE']);
    expect(found(await bundle(['writableComputed']), code)).toEqual(code);
  });

  it('leaves the signals following other sources out of an application creating none, watch() included', async () => {
    const code = ['EffectNode', 'LiveClass', 'liveSignal', 'COMPUTED_PROTOTYPE', 'clearTimeout', 'addEventListener', 'asyncIterator', 'unsubscribe'];
    expect(found(await bundle(['signal', 'untracked', 'watch']), code)).toEqual(['EffectNode']);
    expect(found(await bundle(['signal', 'computed', 'effect', 'resource']), code)).toEqual(['EffectNode', 'COMPUTED_PROTOTYPE']);
    expect(found(await bundle(['fromEvent']), code)).toEqual(['LiveClass', 'liveSignal', 'COMPUTED_PROTOTYPE', 'addEventListener']);
  });

  it('leaves the values a server loaded for the resources out of an application not rendered on one, and their rendering out of every browser', async () => {
    const code = ['adoptResource', 'keyOf', '_serveResource', '_transferResource'];
    expect(found(await bundle(['resource', '_setReactivityHost'], true), code)).toEqual(['adoptResource', 'keyOf']);
    expect(found(await bundle(['resource', '_setReactivityHost']), code)).toEqual([]);
    // Nor where no framework sets a host
    expect(found(await bundle(['resource'], true), code)).toEqual([]);
  });

  it('holds nothing of the devtools in a build for production', async () => {
    expect(await bundle(['effect'], true, true)).toContain('DEVTOOLS');
    expect(await bundle(['effect'], true)).not.toContain('DEVTOOLS');
    expect(await bundle(['writableComputed'], true, true)).toContain('.writes = ');
    expect(await bundle(['writableComputed'], true)).not.toContain('.writes = ');
  });

  it('holds the message of a resource failing unread in development only', async () => {
    expect(await bundle(['resource'], true, true)).toContain('nothing reads its error()');
    const production = await bundle(['resource'], true);
    expect(production).not.toContain('nothing reads its error()');
    expect(production).not.toContain('WeakSet');
  });
});
