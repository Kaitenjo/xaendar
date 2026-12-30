import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, defaultClientConditions, defaultServerConditions } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { createConfigEnvironmentHook } from './config-environment';

/**
 * What the hook reads of the state: a project rendering on the server by default.
 */
type State = Pick<XaendarPluginState, 'ssr' | 'library'>;

const RENDERING: State = { ssr: { entry: 'entry-server.ts' } };

/**
 * What the hook gives the environments of the browser and of the server of a project rendering nothing there.
 */
const CLIENT = { resolve: { conditions: ['xaendar-flags', ...defaultClientConditions] } };
const SERVER = { resolve: { conditions: ['xaendar-flags', ...defaultServerConditions] } };

/**
 * A library built alone, which renders on the server or not.
 */
const library = (ssr: boolean): State => ({ library: { name: '@acme/ui', root: '/ui', entry: '/ui/src/public-api.ts', ssr, customElements: [] } satisfies WorkspaceLibrary });

/**
 * Runs the hook as Vite does for an environment.
 */
const run = (name: string, config: object = {}, state: State = {}, isSsrTargetWebworker = false): unknown => (createConfigEnvironmentHook(state) as unknown as (name: string, config: object, env: object) => unknown)(name, config, { isSsrTargetWebworker });

describe('createConfigEnvironmentHook()', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('tells the router the bundle of the browser from the ones of the server, by the consumer of the environment', () => {
    vi.stubEnv('VITEST', '');
    expect(run('client')).toEqual({ define: { __XAENDAR_SERVER__: 'false' }, ...CLIENT });
    expect(run('ssr')).toEqual({ define: { __XAENDAR_SERVER__: 'true' }, ...SERVER });
    expect(run('worker', { consumer: 'server' })).toEqual({ define: { __XAENDAR_SERVER__: 'true' }, ...SERVER });
    expect(run('client', { consumer: 'server' })).toEqual({ define: { __XAENDAR_SERVER__: 'true' }, ...SERVER });
    expect(run('preview', { consumer: 'client' })).toEqual({ define: { __XAENDAR_SERVER__: 'false' }, ...CLIENT });
  });

  it('defines nothing under Vitest, whose specs keep the whole router', () => {
    expect(run('client')).toEqual(CLIENT);
    expect(run('ssr')).toEqual(SERVER);
  });

  it('reads the code for the server of the compiled libraries in the environments of the server, when the project or the library built renders there', () => {
    const conditions = ['xaendar-server', 'xaendar-flags', ...defaultServerConditions];

    expect(run('ssr', {}, RENDERING)).toEqual({ resolve: { conditions } });
    expect(run('worker', { consumer: 'server' }, RENDERING)).toEqual({ resolve: { conditions } });
    expect(run('client', {}, RENDERING)).toEqual(CLIENT);
    expect(run('ssr', {}, library(true))).toEqual({ resolve: { conditions } });
    expect(run('ssr', {}, library(false))).toEqual(SERVER);
  });

  it('keeps the conditions of the environment: the ones the configuration lists, to which Vite adds these, or the defaults of a server of web workers', () => {
    expect(run('ssr', { resolve: { conditions: ['workerd'] } }, RENDERING)).toEqual({ resolve: { conditions: ['xaendar-server', 'xaendar-flags'] } });
    expect(run('client', { resolve: { conditions: ['custom'] } })).toEqual({ resolve: { conditions: ['xaendar-flags'] } });
    expect(run('ssr', {}, RENDERING, true)).toEqual({ resolve: { conditions: ['xaendar-server', 'xaendar-flags', ...defaultClientConditions] } });
  });

  it('leads the imports of a library to its code for the server on the server, and to the one of the browser there', async () => {
    const root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-server-condition-'))));
    mkdirSync(`${root}/node_modules/@acme/ui/server`, { recursive: true });
    writeFileSync(`${root}/node_modules/@acme/ui/package.json`, JSON.stringify({ name: '@acme/ui', type: 'module', exports: { '.': { 'xaendar-server': './server/public-api.js', default: './public-api.js' } } }));
    writeFileSync(`${root}/node_modules/@acme/ui/public-api.js`, '');
    writeFileSync(`${root}/node_modules/@acme/ui/server/public-api.js`, '');
    const server = await createServer({ root, configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, ssr: { noExternal: ['@acme/ui'] }, plugins: [{ name: 'xaendar', configEnvironment: createConfigEnvironmentHook(RENDERING) }] });
    try {
      const resolve = async (name: string) => (await server.environments[name].pluginContainer.resolveId('@acme/ui', `${root}/main.ts`))?.id;

      expect(await resolve('ssr')).toBe(`${root}/node_modules/@acme/ui/server/public-api.js`);
      expect(await resolve('client')).toBe(`${root}/node_modules/@acme/ui/public-api.js`);
    } finally {
      await server.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
