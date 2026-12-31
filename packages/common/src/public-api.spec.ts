import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * Bundles a module importing the given code of the package, without comments.
 */
async function bundle(code: string): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? code.replaceAll('@xaendar/common', entry) : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

describe('the bundle of @xaendar/common', () => {
  it('holds nothing an application does not use', async () => {
    const unused = await bundle(`import '@xaendar/common';`);
    const used = await bundle(`import { scanElements } from '@xaendar/common'; console.log(scanElements);`);

    expect(unused.trim()).toBe('');
    expect(used).toContain('noembed');
  });
});
