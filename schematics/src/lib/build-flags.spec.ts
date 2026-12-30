import { build as buildWithEsbuild } from 'esbuild';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBuildFlagsPlugin, createFlagFiles } from './build-flags.js';

/**
 * The module of the flags of the package the specs build.
 */
const FLAGS = `declare const process: { readonly env: { readonly NODE_ENV?: string } };
declare const __XAENDAR_DEV__: boolean | undefined;
declare const __XAENDAR_SERVER__: boolean | undefined;
declare const __XAENDAR_HYDRATION__: boolean | undefined;
declare const __XAENDAR_ORIGIN__: string | undefined;
function readDevMode(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return true;
  }
}
export const DEV_MODE = typeof __XAENDAR_DEV__ === 'boolean' ? __XAENDAR_DEV__ : /* @__PURE__ */ readDevMode();
export const DEV = typeof __XAENDAR_DEV__ === 'boolean' && __XAENDAR_DEV__;
export const SERVER = typeof __XAENDAR_SERVER__ !== 'boolean' || __XAENDAR_SERVER__;
export const HYDRATION = typeof __XAENDAR_HYDRATION__ !== 'boolean' || __XAENDAR_HYDRATION__;
export const ORIGIN = typeof __XAENDAR_ORIGIN__ === 'string' ? __XAENDAR_ORIGIN__ : 'no origin';
`;

/**
 * The entry of that package: each function is called under one flag only.
 */
const ENTRY = `import { DEV as SERVING, DEV_MODE, HYDRATION, ORIGIN, SERVER } from './flags';
function check() { console.log('code of the development'); }
function forward() { console.log('code of the server'); }
function adopt() { console.log('code of the hydration'); }
function watch() { console.log('code of the dev server'); }
export class Node {
  public DEV_MODE = 'member';
  public start(options: { SERVER?: boolean }): string {
    if (DEV_MODE) { check(); }
    if (SERVER && !options.SERVER) { forward(); }
    if (HYDRATION) { adopt(); }
    if (SERVING) { watch(); }
    return this.DEV_MODE + ORIGIN;
  }
}
export { DEV_MODE as _DEV_MODE } from './flags';
`;

/**
 * The flags as `xd build` defines them for an application not rendered on the server.
 */
const ALL_OFF = { __XAENDAR_DEV__: 'false', __XAENDAR_SERVER__: 'false', __XAENDAR_HYDRATION__: 'false' };

let root: string;

/**
 * Writes files in the folder of the spec.
 */
function write(files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/**
 * Builds the package and installs it for the application of the folder.
 *
 * @returns The code of its entry and the `imports` of its `package.json`.
 */
async function buildPackage(entry = ENTRY): Promise<{ code: string, imports: ReturnType<typeof createFlagFiles>['imports'] }> {
  write({ 'src/flags.ts': FLAGS, 'src/index.ts': entry });
  const sources = new Map<string, string>();
  const [{ output }] = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    plugins: [createBuildFlagsPlugin(sources)],
    build: { write: false, minify: false, target: 'esnext', lib: { entry: join(root, 'src/index.ts'), formats: ['es'], fileName: 'index' } }
  }) as Rolldown.RolldownOutput[];
  const { files, imports } = createFlagFiles(sources, 'dist');
  const installed = Object.fromEntries(Object.entries({ ...files, 'index.js': output[0].code }).map(([path, content]) => [`node_modules/pkg/dist/${path}`, content]));
  write({
    ...installed,
    'node_modules/pkg/package.json': JSON.stringify({ name: 'pkg', version: '1.0.0', type: 'module', sideEffects: false, exports: './dist/index.js', imports }),
    'app.js': `import { Node } from 'pkg';\nconsole.log(new Node().start({}));`
  });
  return { code: output[0].code, imports };
}

/**
 * Tells which code of the package an application holds.
 */
function kept(code: string): string[] {
  return ['development', 'server', 'hydration', 'dev server'].filter(name => code.includes(`code of the ${name}`));
}

/**
 * Bundles the application with esbuild.
 */
async function bundleWithEsbuild(define: Record<string, string> = {}, conditions?: string[]): Promise<string> {
  const { outputFiles } = await buildWithEsbuild({ entryPoints: [join(root, 'app.js')], bundle: true, minify: true, format: 'esm', write: false, define, conditions });
  return outputFiles[0].text;
}

/**
 * Bundles the application with Vite, without the plugin of `@xaendar/build-tools`.
 */
async function bundleWithVite(ssr = false, conditions?: string[]): Promise<string> {
  const { output } = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    mode: 'production',
    ...(ssr && { ssr: { noExternal: true, resolve: { conditions } } }),
    build: { write: false, ssr, rolldownOptions: { input: join(root, 'app.js') } }
  }) as Rolldown.RolldownOutput;
  return output[0].code;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-build-flags-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the flags of a package', () => {
  it('are written in the conditions reading them, never in a member of the same name', async () => {
    const { code } = await buildPackage();
    expect(code).toContain(`if (DEV_MODE && (typeof __XAENDAR_DEV__ !== "boolean" || __XAENDAR_DEV__))`);
    expect(code).toContain(`if (SERVER && (typeof __XAENDAR_SERVER__ !== "boolean" || __XAENDAR_SERVER__) && !options.SERVER)`);
    expect(code).toContain(`if (typeof __XAENDAR_HYDRATION__ !== "boolean" || __XAENDAR_HYDRATION__)`);
    expect(code).toContain(`if (typeof __XAENDAR_DEV__ === "boolean" && __XAENDAR_DEV__)`);
    expect(code).toContain('return this.DEV_MODE + ORIGIN');
    expect(code).toContain('DEV_MODE as _DEV_MODE');
  });

  it('are read from a file chosen by the conditions of the bundler, the ones of a server first', async () => {
    const { imports } = await buildPackage();
    expect(imports).toEqual({
      '#dev-mode': { 'xaendar-flags': './dist/flags/dev-mode.js', production: './dist/flags/dev-mode.production.js', default: './dist/flags/dev-mode.js' },
      '#server': {
        'xaendar-flags': './dist/flags/server.js',
        workerd: './dist/flags/server.js',
        worker: './dist/flags/server.js',
        browser: './dist/flags/server.browser.js',
        default: './dist/flags/server.js'
      }
    });
    expect(Object.keys(imports!['#dev-mode'])).toEqual(['xaendar-flags', 'production', 'default']);
    expect(Object.keys(imports!['#server'])).toEqual(['xaendar-flags', 'workerd', 'worker', 'browser', 'default']);
  });

  it('give no import to a package reading none', async () => {
    expect((await buildPackage(`export class Node { public start(): string { return 'started'; } }`)).imports).toBeUndefined();
  });

  it('refuse a module declaring the name of one again, or giving it as a shorthand property', async () => {
    await expect(buildPackage(`import { SERVER } from './flags';\nexport const read = (SERVER: boolean): boolean => SERVER;`)).rejects.toThrow('the flag SERVER is declared again');
    await expect(buildPackage(`import { SERVER } from './flags';\nexport const flags = { SERVER };`)).rejects.toThrow('the flag SERVER is declared again');
  });
});

describe('an application bundled without the plugin of @xaendar/build-tools', () => {
  // As the build commands of the bundlers do: Vite gives the condition of the production by it
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('leaves out with esbuild what the flags it defines guard', async () => {
    await buildPackage();
    expect(kept(await bundleWithEsbuild(ALL_OFF))).toEqual([]);
    expect(kept(await bundleWithEsbuild({ __XAENDAR_HYDRATION__: 'false' }, ['worker']))).toEqual(['development', 'server', 'dev server']);
    expect(kept(await bundleWithEsbuild({ __XAENDAR_DEV__: 'true' }))).toContain('dev server');
  });

  it('leaves out with Vite the code of the development and of the server, with nothing defined for them', async () => {
    await buildPackage();
    expect(kept(await bundleWithVite())).toEqual(['hydration', 'dev server']);
  });

  it('keeps the code of the server in a bundle for a server or for a worker', async () => {
    await buildPackage();
    expect(kept(await bundleWithVite(true))).toEqual(['server', 'hydration', 'dev server']);
    expect(kept(await bundleWithVite(true, ['workerd', 'worker', 'browser']))).toContain('server');
  });

  it('leaves what is kept to what the plugin of @xaendar/build-tools defines, whatever the other conditions', async () => {
    await buildPackage();
    expect(kept(await bundleWithVite(true, ['production', 'browser']))).toEqual(['hydration', 'dev server']);
    expect(kept(await bundleWithVite(true, ['xaendar-flags', 'production', 'browser']))).toEqual(['development', 'server', 'hydration', 'dev server']);
  });
});
