import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import { xaendarPlugin } from './plugin';

describe('the page of a build', () => {
  let root: string;

  beforeEach(() => {
    root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-page-'))));
    mkdirSync(`${root}/src`);
    const files = {
      'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true }, include: ['src'] }),
      'src/index.html': '<!DOCTYPE html><html><head></head><body><script type="module" src="./main.ts"></script></body></html>',
      'src/main.ts': 'await import(\'./bootstrap\');\nexport {};\n',
      'src/bootstrap.ts': 'document.title = \'started\';\nawait import(\'./root\');\nexport {};\n',
      'src/root.ts': 'document.body.onclick = () => import(\'./lazy\');\nexport {};\n',
      'src/lazy.ts': 'document.title = \'lazy\';\nexport {};\n'
    };
    for (const [path, content] of Object.entries(files)) {
      writeFileSync(`${root}/${path}`, content);
    }

    vi.spyOn(process, 'cwd').mockReturnValue(root);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  /**
   * Builds the application.
   *
   * @param modulePreload - The option of Vite, its default when left out.
   * @returns The names of the modules the page preloads, and whether its code asks again for the ones that failed.
   */
  const buildPage = async (modulePreload?: false): Promise<{ preloads: string[], asksAgain: boolean }> => {
    const { output } = await build({ root: `${root}/src`, configFile: false, logLevel: 'silent', plugins: [xaendarPlugin()], build: { write: false, modulePreload } }) as Rolldown.RolldownOutput;
    const html = String((output.find(file => file.fileName === 'index.html') as Rolldown.OutputAsset).source);
    return {
      preloads: Array.from(html.matchAll(/<link rel="modulepreload"[^>]* href="\/assets\/(\w+)-/g), ([, name]) => name),
      asksAgain: output.some(file => file.type === 'chunk' && /addEventListener\([`'"]vite:preloadError/.test(file.code))
    };
  };

  it('preloads what the start always loads, and asks again for a module that did not arrive, through the helper of Vite', async () => {
    const { preloads, asksAgain } = await buildPage();

    expect(preloads).toEqual(expect.arrayContaining(['bootstrap', 'root']));
    expect(preloads).not.toContain('lazy');
    expect(asksAgain).toBe(true);
  }, 60_000);

  it('does neither when Vite is told to preload no module', async () => {
    expect(await buildPage(false)).toEqual({ preloads: [], asksAgain: false });
  }, 60_000);
});
