import babel from '@rolldown/plugin-babel';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type HotPayload, type Plugin, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import { xaendarPlugin } from './plugin';

/**
 * The plugin of Babel transpiling the decorators, as the one of the CLI does.
 */
const DECORATORS = createRequire(import.meta.url).resolve('@babel/plugin-proposal-decorators');

/**
 * Time a spec starting a dev server may take.
 */
const TIMEOUT = 60_000;

describe('a file saved while the dev server loads its module', () => {
  let root: string;
  let server: ViteDevServer;

  /**
   * Writes a file of the project.
   */
  const write = (path: string, content: string): void => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  beforeEach(() => {
    root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-saved-'))));
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true, paths: { '@xaendar/core': ['./stubs/core.ts'] } }, include: ['src'] }));
    write('stubs/core.ts', 'export class CustomElement { }\nexport const WebComponent = (_options: object) => (_class: unknown) => undefined;\n');
    write('src/app.xd.component.ts', "import { CustomElement, WebComponent } from '@xaendar/core';\n@WebComponent({ selector: 'x-app', templateUrl: './app.xd.component.html', styleUrl: './app.xd.component.css' })\nexport class App extends CustomElement { }\n");
    write('src/app.xd.component.html', '<p>before</p>');
    write('src/app.xd.component.css', "@import './part.css';\n");
    write('src/part.css', 'p { --state: before }');
    vi.spyOn(process, 'cwd').mockReturnValue(root);
  });

  afterEach(async () => {
    await server.close();
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  it.each([
    ['template', 'src/app.xd.component.html', '<p>after</p>'],
    ['style', 'src/app.xd.component.css', 'p { --state: after }'],
    ['style', 'src/part.css', 'p { --state: after }']
  ])('has the module of the %s read again from %s, and the page told', async (kind, path, content) => {
    const read = Promise.withResolvers<void>();
    const saved = Promise.withResolvers<void>();
    const slow: Plugin = {
      name: 'slow',
      async transform(_code, id) {
        if (id.includes(`xaendar-${kind}`)) {
          read.resolve();
          await saved.promise;
        }
      }
    };
    server = await createServer({
      root, configFile: false, logLevel: 'silent', plugins: [slow, babel({ plugins: [[DECORATORS, { version: '2023-11' }]] }), xaendarPlugin()], resolve: { alias: { '@xaendar/core': `${root}/stubs/core.ts` } },
      server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }
    });
    const { client } = server.environments;
    const send = vi.spyOn(client.hot, 'send').mockImplementation((_payload: HotPayload | string) => undefined);
    await client.transformRequest('/src/app.xd.component.ts');
    const { url } = [...client.moduleGraph.idToModuleMap.values()].find(({ id }) => id?.includes(`xaendar-${kind}`))!;
    const first = client.transformRequest(url);
    await read.promise;

    write(path, content);
    server.watcher.emit('change', `${root}/${path}`);
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'full-reload' })), { timeout: TIMEOUT / 2 });
    saved.resolve();

    expect((await first)?.code).toContain('before');
    expect((await client.transformRequest(url))?.code).toContain('after');
  }, TIMEOUT);
});
