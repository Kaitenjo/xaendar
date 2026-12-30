import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import { toPosixPath } from '../../utils/path/path.utils';
import { compileStyle } from './compile-style';

// Apart from the other specs: Vite reads once for the whole process where the compiler of Sass is
describe('compileStyle() with sass-embedded', () => {
  let root: string;

  beforeEach(() => {
    root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-sass-embedded-'))));
    const files = {
      'main.js': 'export {};\n',
      'node_modules/sass-embedded/package.json': '{ "name": "sass-embedded", "version": "1.0.0", "type": "module", "main": "index.js" }',
      'node_modules/sass-embedded/index.js': 'export const initAsyncCompiler = async () => ({ compileStringAsync: async css => ({ css, loadedUrls: [] }), dispose: async () => disposeSass() });\n'
    };
    mkdirSync(`${root}/node_modules/sass-embedded`, { recursive: true });
    for (const [path, content] of Object.entries(files)) {
      writeFileSync(`${root}/${path}`, content);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(root, { recursive: true, force: true });
  });

  it.each(['postcss', 'lightningcss'] as const)('lets Vite close the process of the compiler once the build ends, which would never end: %s', async transformer => {
    const dispose = vi.fn();
    vi.stubGlobal('disposeSass', dispose);
    const host = { readFile: () => '.a { color: red }' } as unknown as NodeCompilerHost;
    let cssText: string | undefined;

    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      css: { transformer },
      build: { write: false, lib: { entry: `${root}/main.js`, formats: ['es'] } },
      plugins: [{
        name: 'style',
        async load(id) {
          if (id.endsWith('/main.js')) {
            ({ cssText } = await compileStyle(`${root}/a.scss`, host, this.environment.getTopLevelConfig()));
          }
        }
      }]
    });

    expect(cssText).toMatch(/^\.a \{\s+color: red;?\s+\}$/);
    expect(dispose).toHaveBeenCalledOnce();
  });
});
