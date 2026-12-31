import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPanelMiddleware, findRuntimeEntries, generateDevtoolsModule, generateSignalNames } from './devtools.utils';

let dir: string;

/**
 * Writes a file of the temporary folder.
 */
function write(path: string, content = ''): void {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), content);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'xaendar-devtools-'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('findRuntimeEntries()', () => {
  it('gives the entries of the packages installed for the project, but the ones Vite does not optimize', () => {
    expect(findRuntimeEntries(dir, [])).toEqual([]);
    write('node_modules/@xaendar/core/package.json');
    write('app/node_modules/@xaendar/di/package.json');
    expect(findRuntimeEntries(join(dir, 'app'), [])).toEqual(['@xaendar/core/devtools', '@xaendar/di/devtools']);
    expect(findRuntimeEntries(join(dir, 'app'), ['@xaendar/core'])).toEqual(['@xaendar/di/devtools']);
  });
});

describe('generateDevtoolsModule()', () => {
  it('starts the devtools with the runtime of the application, loaded when they need it', () => {
    expect(generateDevtoolsModule('/', true)).toBe(`import { startDevtools } from '@xaendar/devtools';

startDevtools(() => Promise.all([import('@xaendar/core/devtools'), import('@xaendar/di/devtools')]), { panel: "/__xaendar/devtools/" });
`);
    expect(generateDevtoolsModule('/app/', false)).toContain('startDevtools(() => Promise.all([import(\'@xaendar/core/devtools\')]), { panel: "/app/__xaendar/devtools/" });');
  });
});

describe('generateSignalNames()', () => {
  it('names the constants a module sets to the result of a call', () => {
    const code = `import { signal } from '@xaendar/reactivity';
export const count = signal(0);
const user = signal(null), { a } = read(), limit = 3;
let changing = signal(1);
export function read() { const local = signal(2); return { local }; }
`;
    expect(generateSignalNames('/src/state/cart.service.ts', code)).toBe('\n;globalThis.__XAENDAR_DEVTOOLS__?.names("cart.service", { count, user });');
  });

  it.each(['signal([]) as Signal<string[]>', 'signal(0) satisfies Signal<number>', 'signal(0)!', '(signal(0))', '<Signal<number>>signal(0)', '((signal([]) as unknown) as Signal<string[]>)!'])('names a constant set to %s', value => {
    expect(generateSignalNames('/src/state.ts', `export const items = ${value};`)).toBe('\n;globalThis.__XAENDAR_DEVTOOLS__?.names("state", { items });');
  });

  it('adds nothing to a module declaring none, to the ones of a package and to what is no script', () => {
    const code = 'const count = signal(0);';
    expect(generateSignalNames('/src/state.ts', 'const limit = 3;')).toBe('');
    expect(generateSignalNames('/src/state.ts', 'export {};')).toBe('');
    expect(generateSignalNames('/node_modules/lib/state.js', code)).toBe('');
    expect(generateSignalNames('/src/state.ts?raw', code)).toBe('');
    expect(generateSignalNames('\0virtual:state.js', code)).toBe('');
    expect(generateSignalNames('/src/style.css', code)).toBe('');
  });
});

describe('createPanelMiddleware()', () => {
  /**
   * Requests a URL from the middleware.
   *
   * @returns The response, `undefined` when it passes the request on.
   */
  async function request(url: string, { base = '/', headers, agent = join(dir, 'package/dist/xaendar-devtools.js') as string | null }: { base?: string, headers?: Record<string, string>, agent?: string | null } = {}) {
    const resolveId = vi.fn(async () => agent && { id: agent });
    const middleware = createPanelMiddleware({ config: { base, server: { headers } }, environments: { client: { pluginContainer: { resolveId } } } } as unknown as ViteDevServer);
    const { promise, resolve } = Promise.withResolvers<{ status: number, headers: Record<string, unknown>, body: string } | undefined>();
    const sent: Record<string, unknown> = {};
    const response = {
      statusCode: 0,
      setHeader: (name: string, value: unknown) => { sent[name] = value; },
      end: (body: Buffer | string) => resolve({ status: response.statusCode, headers: sent, body: String(body) })
    };
    middleware({ url } as never, response as unknown as ServerResponse, () => resolve(undefined));
    return promise;
  }

  it('serves the panel of the package, with the headers of the server', async () => {
    write('package/panel/index.html', '<xdt-panel>');
    write('package/panel/assets/index.js', 'start();');
    write('package/panel/assets/font.woff2', 'font');
    write('package/secret.txt', 'secret');
    expect(await request('/__xaendar/devtools/?x=1', { headers: { 'Cross-Origin-Embedder-Policy': 'require-corp' } })).toEqual({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cross-Origin-Embedder-Policy': 'require-corp' }, body: '<xdt-panel>' });
    expect(await request('/app/__xaendar/devtools/assets/index.js', { base: '/app/' })).toMatchObject({ status: 200, headers: { 'Content-Type': 'text/javascript; charset=utf-8' }, body: 'start();' });
    expect(await request('/__xaendar/devtools/assets/font.woff2')).toMatchObject({ headers: { 'Content-Type': 'application/octet-stream' } });
    expect(await request('/__xaendar/devtools/missing.js')).toMatchObject({ status: 404, body: 'Not found' });
    expect(await request('/__xaendar/devtools/..%2f..%2fpackage/secret.txt')).toMatchObject({ status: 404, body: 'Not found' });
  });

  it('serves the panel built in the repository of Xaendar, or says how to build it', async () => {
    const agent = join(dir, 'packages/devtools/src/public-api.ts');
    expect(await request('/__xaendar/devtools/', { agent })).toMatchObject({ status: 404, body: expect.stringContaining('npm run build:devtools') });
    expect(await request('/__xaendar/devtools/', { agent: null })).toMatchObject({ status: 404 });
    write('dist/@xaendar/devtools/panel/index.html', 'built');
    expect(await request('/__xaendar/devtools/', { agent })).toMatchObject({ status: 200, body: 'built' });
  });

  it('passes on every other request', async () => {
    expect(await request('/src/main.ts')).toBeUndefined();
    expect(await request('/%E0%A4%A')).toBeUndefined();
  });
});
