import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { PluginContext } from 'rolldown';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { createConfigHook } from '../config/config';
import { createLoadHook } from '../load/load';
import { createTemplateModuleSpecifier } from '../plugin-utils/plugin.utils';

/**
 * Temporary directory holding the fixture project.
 */
let root: string;

/**
 * A template written with the syntax of the fake extension.
 */
const TEMPLATE = '@shout (\'hi\') {\n  <b>x</b>\n} @other {\n  y\n}\n';

/**
 * Writes some files under the temporary directory, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary directory.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-extensions-'))));
  write({
    'app/package.json': { name: 'app', dependencies: { '@acme/fake': '^1.0.0' } },
    'app/src/foo.xd.component.html': TEMPLATE,
    // The module of an extension is the fake one the specs of the compiler use, found as any module of the project is
    'app/node_modules/@acme/fake/package.json': { name: '@acme/fake', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } },
    'app/node_modules/@acme/fake/compiler.js': 'export { fakeExtension as default } from \'@xaendar/compiler/testing\';\n',
    'plain/package.json': { name: 'plain' },
    'plain/src/foo.xd.component.html': '<p>x</p>'
  });
});

afterEach(() => {
  clearCompilerExtensionsCache();
  vi.restoreAllMocks();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * Builds the state of the plugin of a project: the one `xaendarPlugin` creates, the hooks reading it.
 *
 * @param project - The folder of the project, which the commands run from.
 * @param compilerExtensionNames - The extensions `xaendar.json` lists.
 * @returns The state.
 */
function createState(project: string, compilerExtensionNames: string[] = []): XaendarPluginState {
  vi.spyOn(process, 'cwd').mockReturnValue(`${root}/${project}`);
  const read = (path: string) => (path === `${root}/${project}/src/foo.xd.component.html` ? (project === 'app' ? TEMPLATE : '<p>x</p>') : undefined);
  return {
    host: { fileExists: (path: string) => read(path) !== undefined, readFile: read } as unknown as NodeCompilerHost,
    compilerOptions: {},
    projectFileNames: [],
    customElements: [],
    strictEvents: true,
    security: {},
    styles: [],
    minifyStyles: false,
    isBuild: false,
    moduleFiles: new Set([`${root}/${project}/src/foo.xd.component.html`]),
    root: `${root}/${project}`,
    staticReport: false,
    logInfo: vi.fn(),
    setLogger: vi.fn(),
    logError: vi.fn(),
    strategies: { client: CLIENT_STRATEGY, server: SERVER_STRATEGY },
    compilerExtensionNames
  };
}

/**
 * Loads the template as the plugin does in an environment, with the extensions the state holds.
 *
 * @param state - The state of the plugin.
 * @param project - The folder of the project.
 * @param consumer - The environment: the browser or the server.
 * @returns The code of the module of the template.
 */
async function load(state: XaendarPluginState, project: string, consumer: 'client' | 'server'): Promise<string> {
  const ctx = { addWatchFile: vi.fn(), error: (message: string) => { throw new Error(message); }, warn: vi.fn(), environment: { name: consumer === 'client' ? 'client' : 'ssr', config: { consumer } } } as unknown as PluginContext;
  const id = `\0${createTemplateModuleSpecifier(`${root}/${project}/src/foo.xd.component.html`, [])}`;
  const result = await createLoadHook(state).call(ctx, id, { rawId: id, attributes: {} }) as { code: string };
  return result.code;
}

/**
 * Runs the `config` hook of Vite, which loads the extensions, then loads the template.
 *
 * @param state - The state of the plugin.
 * @param project - The folder of the project.
 * @param consumer - The environment: the browser or the server.
 * @returns The code of the module of the template.
 */
async function build(state: XaendarPluginState, project: string, consumer: 'client' | 'server'): Promise<string> {
  await (createConfigHook(state) as unknown as (config: object, env: { mode: string }) => Promise<unknown>)({}, { mode: 'development' });
  return await load(state, project, consumer);
}

describe('the compiler extensions of a project', () => {
  it('compiles a template written with the extension a dependency provides through its package.json, for the browser and the server', async () => {
    const state = createState('app');

    const client = await build(state, 'app', 'client');
    const server = await build(state, 'app', 'server');

    expect(state.extensions?.sources.map(({ extension, package: name }) => [extension, name])).toEqual([[fakeExtension.name, '@acme/fake']]);
    expect(client).toContain('_shout(');
    expect(client).toContain('@acme/fake/runtime');
    expect(server).toContain('_shoutUpper(');
    expect(server).toContain('@acme/fake/server');
  });

  it('compiles the same template with the extension listed in xaendar.json by the name of its package', async () => {
    const state = createState('app', ['@acme/fake']);

    expect(await build(state, 'app', 'client')).toContain('_shout(');
    expect(state.extensions?.sources[0].listed).toBe(true);
  });

  it('keeps the compilation of a project with no extension as it was', async () => {
    const state = createState('plain');

    expect(await build(state, 'plain', 'client')).toContain('function render');
    expect(state.extensions?.registry.isEmpty).toBe(true);
  });

  it('cannot read the syntax of an extension the project does not load', async () => {
    await expect(load(createState('app'), 'app', 'client')).rejects.toThrow();
  });

  it('fails the build when a listed extension is not installed, naming it', async () => {
    const state = createState('app', ['@acme/missing']);

    await expect(build(state, 'app', 'client')).rejects.toThrow('@acme/missing');
  });
});
