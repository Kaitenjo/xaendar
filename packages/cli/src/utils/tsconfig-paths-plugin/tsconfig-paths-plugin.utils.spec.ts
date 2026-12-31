import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type InlineConfig, resolveConfig, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tsconfigAppJson } from '../../commands/new/templates/tsconfig-app-json/tsconfig-app-json';
import { tsconfigJson } from '../../commands/new/templates/tsconfig-json/tsconfig-json';
import { tsconfigSpecJson } from '../../commands/new/templates/tsconfig-spec-json/tsconfig-spec-json';
import { createTsconfigPathsPlugin } from './tsconfig-paths-plugin.utils';

let projectDir: string;
let server: ViteDevServer | undefined;

/**
 * The Vite configuration of the project, with the plugin.
 */
function configOf(config?: InlineConfig): InlineConfig {
  return { configFile: false, logLevel: 'silent', root: join(projectDir, 'src'), plugins: [createTsconfigPathsPlugin()], ...config };
}

beforeEach(() => {
  projectDir = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-tsconfig-paths-')));
  mkdirSync(join(projectDir, 'src', 'core'), { recursive: true });
  writeFileSync(join(projectDir, 'tsconfig.json'), tsconfigJson({}));
  writeFileSync(join(projectDir, 'tsconfig.app.json'), tsconfigAppJson({}));
  writeFileSync(join(projectDir, 'tsconfig.spec.json'), tsconfigSpecJson());
  writeFileSync(join(projectDir, 'src', 'core', 'name.ts'), 'export const NAME = \'shop\';');
  writeFileSync(join(projectDir, 'src', 'main.ts'), 'export { NAME } from \'@/core/name\';');
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  rmSync(projectDir, { recursive: true, force: true });
});

describe('createTsconfigPathsPlugin()', () => {
  it('serves to the browser and to the server a module imported by the alias of a new project', async () => {
    server = await createServer(configOf({ server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } }));

    expect((await server.transformRequest('/main.ts'))!.code).toContain('"/core/name.ts"');
    expect(await server.ssrLoadModule('/main.ts')).toMatchObject({ NAME: 'shop' });
  });

  it.each([
    ['a new project', undefined],
    ['a project whose tsconfig.json leaves them out', { compilerOptions: { paths: { '@/*': ['./src/*'] } }, include: ['src/**/*.ts'], exclude: ['**/*.spec.ts'] }]
  ])('follows the paths in the specs of %s', async (_, tsconfig) => {
    if (tsconfig) {
      writeFileSync(join(projectDir, 'tsconfig.json'), JSON.stringify(tsconfig));
    }

    server = await createServer(configOf({ server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } }));
    const resolve = async (id: string, importer: string) => (await server!.environments.ssr.pluginContainer.resolveId(id, join(projectDir, 'src', importer)))?.id;

    expect(await resolve('@/core/name', 'main.spec.ts')).toMatch(/\/src\/core\/name\.ts$/);
    expect(await resolve('@/core/missing', 'main.spec.ts')).toBeUndefined();
    expect(await resolve('./missing', 'main.spec.ts')).toBeUndefined();
    expect(await resolve('@/core/missing', 'main.ts')).toBeUndefined();
  });

  it('resolves the imports of a spec on a network share from the share', () => {
    const { resolveId } = createTsconfigPathsPlugin();
    const resolve = vi.fn();

    (resolveId as (this: object, source: string, importer: string) => unknown).call({ resolve }, '@/core/name', '//srv/pub/app/src/main.spec.ts');
    expect(resolve).toHaveBeenCalledExactlyOnceWith('@/core/name', '//srv/pub/app/src/index.ts', { skipSelf: true });
  });

  it('keeps what the configuration of the project says', async () => {
    const { resolve } = await resolveConfig(configOf({ resolve: { tsconfigPaths: false } }), 'serve');

    expect(resolve.tsconfigPaths).toBe(false);
  });
});
