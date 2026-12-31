import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({
  spawn: vi.fn()
}));

vi.mock('vite', () => ({
  resolveConfig: vi.fn()
}));

vi.mock('../../utils/build-project/build-project.utils', () => ({
  buildProject: vi.fn()
}));

import type { LocaleBuild } from '../../types/locale-build.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import { buildProject } from '../../utils/build-project/build-project.utils';
import { prerenderCommand } from './prerender.command';

/**
 * Temporary project directory: its build of the browser holds `index.html`, the one of the server the entry.
 */
let projectDir: string;

beforeEach(() => {
  vi.clearAllMocks();
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-prerender-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  // The command ends its process once done
  vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), build: { outDir: '../dist/client' } } as Awaited<ReturnType<typeof resolveConfig>>);
  mkdirSync(join(projectDir, 'dist', 'client'), { recursive: true });
  mkdirSync(join(projectDir, 'dist', 'server'), { recursive: true });
  writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<body><!--xd-ssr--></body>');
  writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export function render(url) { return `<app-root>${url}</app-root>`; }');
  vi.mocked(buildProject).mockResolvedValue(join(projectDir, 'dist', 'server', 'entry-server.js'));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(projectDir, { recursive: true, force: true });
});

/**
 * Reads the `prerendered.json` the command wrote into the build of the server.
 *
 * @param path - Its path from the project, `dist/server/prerendered.json` by default.
 * @returns Its content.
 */
function readManifest(...path: string[]): unknown {
  return JSON.parse(readFileSync(join(projectDir, ...(path.length ? path : ['dist', 'server', 'prerendered.json'])), 'utf-8'));
}

describe('prerenderCommand()', () => {
  it('registers the "prerender" command with its "p" alias', () => {
    const command = prerenderCommand();

    expect(command.name()).toBe('prerender');
    expect(command.aliases()).toContain('p');
  });

  it('builds the project and renders each route into the index.html of its folder in the build of the browser', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/team/'] } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(buildProject).toHaveBeenCalledTimes(1);
    expect(resolveConfig).toHaveBeenCalledWith({}, 'build', 'production', 'production');
    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><app-root>/</app-root></body>');
    expect(readFileSync(join(projectDir, 'dist', 'client', 'team', 'index.html'), 'utf-8')).toBe('<body><app-root>/team/</app-root></body>');
  });

  it('writes the page the entry renders with its title in place of the one of index.html', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<head><title>App</title></head><body><!--xd-ssr--></body>');
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export function render(url) { return { html: `<app-root>${url}</app-root>`, status: 200, title: \'Home $&\' }; }');

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<head><title>Home $&amp;</title></head><body><app-root>/</app-root></body>');
  });

  it('writes whole a page the entry streams', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export const render = () => ({ html: `<p></p>`, stream: new ReadableStream({ start: controller => { controller.enqueue(`<i>1</i>`); controller.enqueue(`<i>2</i>`); controller.close(); } }) });');

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><p></p><i>1</i><i>2</i></body>');
  });

  it('renders with the entry of the server as the build names it, .mjs in a package not declaring "type": "module"', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.mjs'), 'export function render(url) { return `<app-mjs>${url}</app-mjs>`; }');
    vi.mocked(buildProject).mockResolvedValue(join(projectDir, 'dist', 'server', 'entry-server.mjs'));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><app-mjs>/</app-mjs></body>');
  });

  it('renders a route as the path a server gives the entry, starting with a single slash', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['about', '//team'] } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'about', 'index.html'), 'utf-8')).toBe('<body><app-root>/about</app-root></body>');
    expect(readFileSync(join(projectDir, 'dist', 'client', 'team', 'index.html'), 'utf-8')).toBe('<body><app-root>/team</app-root></body>');
  });

  it('writes a route into the folder named by its decoded path, which a static server reads, rendering the path as a server gives it', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/café', '/about us', '/100%zz', '/..news'] } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'café', 'index.html'), 'utf-8')).toBe('<body><app-root>/caf%C3%A9</app-root></body>');
    expect(readFileSync(join(projectDir, 'dist', 'client', 'about us', 'index.html'), 'utf-8')).toBe('<body><app-root>/about%20us</app-root></body>');
    // A path that cannot be decoded names its folder as it is written
    expect(readFileSync(join(projectDir, 'dist', 'client', '100%zz', 'index.html'), 'utf-8')).toBe('<body><app-root>/100%zz</app-root></body>');
    expect(readFileSync(join(projectDir, 'dist', 'client', '..news', 'index.html'), 'utf-8')).toBe('<body><app-root>/..news</app-root></body>');
  });

  it('writes a route with a query string into the folder of its path, rendering it with the query string', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/search?q=tea'] } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'search', 'index.html'), 'utf-8')).toBe('<body><app-root>/search?q=tea</app-root></body>');
  });

  it('exits on a route whose decoded path leads outside of the build of the browser, writing no page', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/..%2F..%2Fescaped'] } }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith('✖  The route /..%2F..%2Fescaped leads outside of the build of the browser: write the path of a page of the application.');
    expect(existsSync(join(projectDir, 'escaped'))).toBe(false);
    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><!--xd-ssr--></body>');
  });

  it.each([
    ['an encoded slash', '/users/..%2F'],
    ['an encoded slash after a name', '/users/a%2F..%2F..%2Fabout'],
    ['an encoded backslash', '/users/a%5Cb'],
    ['an encoded NUL', '/users/a%00']
  ])('exits on a route whose segment holds %s, which would write its page into the folder of another route', async (_description, route) => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', route] } }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The route ${route} holds a segment that is an encoded slash, backslash or NUL, or on Windows a colon: its page would be written into the folder of another route. Leave such values out of the paths to prerender.`);
    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><!--xd-ssr--></body>');
  });

  it.each(['/users/..', '/users/%2e%2e', '/users/.%2E/about?x=1', '/users/.', 'users\\..\\about'])('exits on the route %s, whose dot segment would make its page the one of another route', async route => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: [route] } }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The route ${route} holds a dot segment (. or ..): its page would be written as the one of another route. Leave such values out of the paths to prerender.`);
    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><!--xd-ssr--></body>');
  });

  it('writes a route whose segment cannot be decoded or holds an encoded dot, as it is written', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/a%2Eb'] } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(existsSync(join(projectDir, 'dist', 'client', 'a.b', 'index.html'))).toBe(true);
  });

  it('exits when every route answers 404, listing no page, as below a folder whose entry gives no base', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/about'] } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<head><base href="/shop/"></head><body><!--xd-ssr--></body>');
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export const render = () => ({ html: `<p></p>`, status: 404 });');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(error).toHaveBeenCalledExactlyOnceWith('✖  Every route answers 404, rendered below /shop/: give the options of renderPage() in src/entry-server that base, or list routes of the application.');
    expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
  });

  it('exits on a page whose requests failed, naming them, writing neither it nor the list of the pages', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/broken'] } }));
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export function render(url) {
      if (url !== '/') {
        const failed = globalThis[Symbol.for('xaendar.failedRequests')];
        failed.push({ url: 'api/a', error: new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') }) }, { url: 'api/b', error: new Error('HTTP 503') }, { url: 'api/c', error: 'refused' });
      }
      return '<p></p>';
    }`);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(error).toHaveBeenCalledExactlyOnceWith('✖  The route /broken is not written: the request api/a failed (fetch failed: connect ECONNREFUSED), the request api/b failed (HTTP 503), the request api/c failed (refused). Its page would show the error to everyone.');
    expect(existsSync(join(projectDir, 'dist', 'client', 'broken'))).toBe(false);
    expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
  });

  it.each([
    ['The build of the project', ['/'], 'export const render = () => ``;', () => vi.mocked(buildProject).mockImplementation(() => {
      Reflect.set(globalThis, 'waiting', true);
      return new Promise(() => undefined);
    })],
    ['src/entry-server', ['/'], 'globalThis.waiting = true; await new Promise(() => undefined);', undefined],
    ['A function of the prerenderParams src/entry-server exports', true, 'export const render = () => ``; export const routes = [{ path: `:id` }]; export const prerenderParams = { "/:id": () => { globalThis.waiting = true; return new Promise(() => undefined); } };', undefined],
    ['The route /data', ['/', '/data'], 'export const render = url => { if (url === `/`) { return `home`; } globalThis.waiting = true; return new Promise(() => undefined); };', undefined]
  ] as const)('exits with an error naming what waits for a promise that never settles, once nothing is left running: %s', async (waiting, prerender, entry, prepare) => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender } }));
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), entry);
    prepare?.();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const once = vi.spyOn(process, 'once');

    void prerenderCommand().parseAsync([], { from: 'user' });
    await vi.waitFor(() => expect(Reflect.get(globalThis, 'waiting')).toBe(true), 10_000);
    Reflect.deleteProperty(globalThis, 'waiting');
    const [, listener] = once.mock.calls.find(([event]) => event === 'beforeExit')!;
    process.off('beforeExit', listener);
    listener(0);

    expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith(`✖  ${waiting} waits for a promise that never settles: nothing is left running that could settle it. Do not wait on the server for what only a browser does.`);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
  });

  it('ends the process once done, and listens to its end no more, or once it fails', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    const listeners = process.listenerCount('beforeExit');

    await prerenderCommand().parseAsync([], { from: 'user' });
    expect(process.listenerCount('beforeExit')).toBe(listeners);
    // What the application left open would keep the process running
    expect(process.exit).toHaveBeenCalledExactlyOnceWith(0);
    vi.mocked(buildProject).mockRejectedValue(new Error('build failed'));
    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('build failed');
    expect(process.listenerCount('beforeExit')).toBe(listeners);
  });

  it('exits on two routes written into the same file, writing no page', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/search?q=tea', '/search?q=mate'] } }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The routes /search?q=tea and /search?q=mate are written into the same file, ${join(projectDir, 'dist', 'client', 'search', 'index.html')}: list one of them.`);
    expect(existsSync(join(projectDir, 'dist', 'client', 'search'))).toBe(false);
  });

  it.each(['/users/..', '/..%2F..%2Fescaped', '/users/a%2Fb', '/about?x=1', '/sitemap.xml', '/index.html'])('refuses the route %s xaendar.json lists before building the project', async route => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/about', route], sitemap: 'https://example.com' } }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^✖ {2}The routes? /));
    expect(buildProject).not.toHaveBeenCalled();
  });

  it('exits on two routes differing by their case alone, in a folder ignoring it', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/users/Bob', '/users/bob'] } }));
    // What such a folder answers, whatever the system of the spec
    writeFileSync(join(projectDir, 'dist', 'client', 'INDEX.HTML'), '<body><!--xd-ssr--></body>');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The routes /users/Bob and /users/bob are written into the same file, ${join(projectDir, 'dist', 'client', 'users', 'bob', 'index.html')}: list one of them.`);
    expect(existsSync(join(projectDir, 'dist', 'client', 'users'))).toBe(false);
  });

  it('exits on a route whose segment holds a colon on Windows, where it names the stream of a folder', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/users/one%3A%3A$INDEX_ALLOCATION'] } }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    const run = prerenderCommand().parseAsync([], { from: 'user' }).finally(() => Object.defineProperty(process, 'platform', platform));

    await expect(run).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy.mock.calls[0][0]).toMatch(/^✖ {2}The route \/users\/one%3A%3A\$INDEX_ALLOCATION holds a segment that is .* or on Windows a colon:/);
  });

  it('writes into each page the policy of the project, with the hashes of its inline styles', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', csp: 'default-src \'self\'' } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<head></head><body><!--xd-ssr--></body>');
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export function render() { return \'<style>p{}</style>\'; }');

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toMatch(
      /^<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'sha256-[\w+/=]+'"><\/head><body><style>p\{\}<\/style><\/body>$/
    );
  });

  it('renders the root route by default', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><app-root>/</app-root></body>');
  });

  it('keeps as they are the sequences with a dollar in the text of a page', async () => {
    const page = '<p>$& $\' $` $$</p>';
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<body><!--xd-ssr--><footer></footer></body>');
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export function render() { return ${JSON.stringify(page)}; }`);

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe(`<body>${page}<footer></footer></body>`);
  });

  it('exits when the project does not render on the server, building nothing', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('The project does not render on the server'));
    expect(buildProject).not.toHaveBeenCalled();
  });

  it.each([
    ['/index.html', ['dist', 'client', 'index.html']],
    ['/favicon.ico/a', ['dist', 'client', 'favicon.ico']],
    ['/assets', ['dist', 'client', 'assets', 'index.html']]
  ])('exits on the route %s naming a path the build holds, writing no page', async (route, taken) => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/team', route] } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'favicon.ico'), '');
    mkdirSync(join(projectDir, 'dist', 'client', 'assets', 'index.html'), { recursive: true });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The route ${route} names ${join(projectDir, ...taken)}, which the build of the browser holds: write the path of a page of the application.`);
    expect(existsSync(join(projectDir, 'dist', 'client', 'team'))).toBe(false);
  });

  it('exits when the entry of the server does not export render, writing no page', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export const page = \'<app-root></app-root>\';');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith('✖  src/entry-server does not export render(url): export the function rendering a page on the server.');
    expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toBe('<body><!--xd-ssr--></body>');
  });

  describe('the route table of the entry', () => {
    /**
     * Writes an entry rendering the pages of a small application: a 404 for the paths no route names, a redirect, a
     * page answering 410 and one failing.
     *
     * @param exports - The code of the exports besides `render`.
     */
    const writeEntry = (exports: string) => writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `
      export function render(url) {
        const path = url.split('?')[0];
        if (path === '/old') return { html: '', status: 302, location: '/about' };
        if (path === '/gone') return { html: '<gone-page></gone-page>', status: 410 };
        if (path === '/broken') return { html: '', status: 503 };
        if (['/', '/about', '/users/1', '/users/a%20b', '/old'].includes(path) || path.startsWith('/users/')) return { html: '<app-root>' + path + '</app-root>', title: path };
        return { html: '<missing-page></missing-page>', status: NOT_FOUND };
      }
      const NOT_FOUND = globalThis.notFoundStatus ?? 404;
      ${exports}
    `);

    afterEach(() => {
      delete (globalThis as { notFoundStatus?: number }).notFoundStatus;
    });

    it('renders the routes below the <base href> of index.html, naming them with it and writing their files without it', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true, sitemap: 'https://example.com', redirects: '_redirects' } }));
      writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<head><base href="/shop/"></head><body><!--xd-ssr--></body>');
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `
        export const routes = [{ path: '' }, { path: 'about' }, { path: 'old', redirectTo: '/about' }, { path: '**' }];
        export function render(url) {
          if (url === '/shop/old') return { html: '', status: 302, location: '/shop/about' };
          return { html: '<p>' + url + '</p>', status: ['/shop/', '/shop/about'].includes(url) ? 200 : 404 };
        }`);

      await prerenderCommand().parseAsync([], { from: 'user' });

      const read = (...path: string[]): string => readFileSync(join(projectDir, 'dist', 'client', ...path), 'utf-8');
      expect(read('index.html')).toContain('<p>/shop/</p>');
      expect(read('about', 'index.html')).toContain('<p>/shop/about</p>');
      expect(read('404.html')).toContain('<p>/shop/__xd-not-found__</p>');
      expect(read('_redirects')).toBe('/shop/old /shop/about 302\n');
      expect(read('sitemap.xml').match(/<loc>.*?<\/loc>/g)).toEqual(['<loc>https://example.com/shop/</loc>', '<loc>https://example.com/shop/about</loc>']);
      expect(readManifest()).toEqual({ pages: { '/shop/': { file: 'index.html' }, '/shop/about': { file: 'about/index.html' } }, hidden: ['_redirects', '404.html'] });
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders every route of the table, its patterns filled by prerenderParams, a redirect as a page sending there, and 404.html', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry(`
        export const routes = [{ path: '' }, { path: 'about' }, { path: 'old', redirectTo: '/about' }, { path: 'users/:id' }, { path: 'posts/:slug' }, { path: '**' }];
        export const prerenderParams = { '/users/:id': async () => [{ id: '1' }, { id: 'a b' }] };
      `);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await prerenderCommand().parseAsync([], { from: 'user' });

      const read = (...path: string[]) => readFileSync(join(projectDir, 'dist', 'client', ...path), 'utf-8');
      expect(read('index.html')).toBe('<title>/</title><body><app-root>/</app-root></body>');
      expect(read('users', 'a b', 'index.html')).toBe('<title>/users/a%20b</title><body><app-root>/users/a%20b</app-root></body>');
      expect(read('users', '1', 'index.html')).toBe('<title>/users/1</title><body><app-root>/users/1</app-root></body>');
      expect(read('old', 'index.html')).toContain('<meta http-equiv="refresh" content="0; url=/about">');
      expect(read('404.html')).toBe('<body><missing-page></missing-page></body>');
      expect(existsSync(join(projectDir, 'dist', 'client', 'posts'))).toBe(false);
      expect(warn).toHaveBeenCalledWith('⚠  /posts/:slug has no function in the prerenderParams src/entry-server exports: its pages are not prerendered.');
    });

    it('writes no 404.html without a ** route of the first level, nor when its page does not answer 404', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry('export const routes = [{ path: \'\' }, { path: \'**\' }];');
      (globalThis as { notFoundStatus?: number }).notFoundStatus = 200;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(existsSync(join(projectDir, 'dist', 'client', '404.html'))).toBe(false);
      expect(warn).toHaveBeenCalledWith('⚠  /__xd-not-found__ answers 200, not 404: another route than ** matches it, so / gets no 404.html.');
    });

    it('writes the 404.html of each route holding a ** route, its parameters filled once, each folder once', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry(`
        export const routes = [{ path: ':lang', children: [{ path: '**' }] }, { path: 'it', children: [{ path: '**' }] }, { path: 'users', children: [{ path: ':id' }, { path: '**' }] }, { path: '**' }];
        export const prerenderParams = {
          '/:lang': () => {
            globalThis.langCalls = (globalThis.langCalls ?? 0) + 1;
            return [{ lang: 'it' }];
          },
          '/users/:id': () => [{ id: '1' }]
        };
      `);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const render = vi.fn<(url: string) => void>();
      vi.spyOn(console, 'log').mockImplementation((message: string) => render(message));
      await prerenderCommand().parseAsync([], { from: 'user' });

      const client = join(projectDir, 'dist', 'client');
      expect((globalThis as { langCalls?: number }).langCalls).toBe(1);
      delete (globalThis as { langCalls?: number }).langCalls;
      expect(readFileSync(join(client, '404.html'), 'utf-8')).toBe('<body><missing-page></missing-page></body>');
      expect(readFileSync(join(client, 'it', '404.html'), 'utf-8')).toBe('<body><missing-page></missing-page></body>');
      // The route it and the pattern :lang filled name the same folder, whose 404.html is written once
      expect(render.mock.calls.filter(([message]) => message.startsWith('✔  /it/404 '))).toHaveLength(1);
      // The page of /users/__xd-not-found__ is the one of :id
      expect(existsSync(join(client, 'users', '404.html'))).toBe(false);
      expect(warn).toHaveBeenCalledWith('⚠  /users/__xd-not-found__ answers 200, not 404: another route than ** matches it, so /users gets no 404.html.');
    });

    it('exits on a parameter that is a dot segment, in the folder of a 404.html too', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry(`
        export const routes = [{ path: ':lang/home' }, { path: ':lang', children: [{ path: '**' }] }];
        export const prerenderParams = { '/:lang/home': () => [], '/:lang': () => [{ lang: '..' }] };
      `);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
      expect(consoleErrorSpy).toHaveBeenCalledWith('✖  The route /.. holds a dot segment (. or ..): its page would be written as the one of another route. Leave such values out of the paths to prerender.');
    });

    it('writes no page for a route holding nested routes alone, and checks the folder of its 404.html as the ones of the pages', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      writeEntry(`
        export const routes = [{ path: '' }, { path: ':lang', children: [{ path: 'about' }, { path: '**' }] }];
        export const prerenderParams = { '/:lang': () => [{ lang: globalThis.langOfPages ?? 'it' }], '/:lang/about': () => [{ lang: 'it' }] };
      `);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(existsSync(join(projectDir, 'dist', 'client', 'it', 'index.html'))).toBe(false);
      expect(readManifest()).toEqual({ pages: { '/': { file: 'index.html' } }, hidden: ['it/about/index.html', 'it/404.html'] });

      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });
      vi.stubGlobal('langOfPages', 'it/about');
      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
      vi.unstubAllGlobals();
      expect(error).toHaveBeenCalledWith('✖  The route /it%2Fabout holds a segment that is an encoded slash, backslash or NUL, or on Windows a colon: its page would be written into the folder of another route. Leave such values out of the paths to prerender.');
    });

    it('writes a page answering 4xx with a warning, and stops at a page answering 5xx', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/gone', '/broken'] } }));
      writeEntry('');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(readFileSync(join(projectDir, 'dist', 'client', 'gone', 'index.html'), 'utf-8')).toBe('<body><gone-page></gone-page></body>');
      expect(warn).toHaveBeenCalledWith('⚠  The route /gone answers 410: its page is written all the same.');
      expect(error).toHaveBeenCalledWith('✖  The route /broken answers 503: fix the error of its page.');
      expect(existsSync(join(projectDir, 'dist', 'client', 'broken'))).toBe(false);
      // The server renders every page of a build the command did not finish
      expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
    });

    it.each([
      ['its rendering', `if (url === '/about') throw new Error('down'); return { html: '' };`, '/about'],
      ['its document', `return { html: '', jsonLd: url === '/about' ? [1n] : [] };`, '/about'],
      ['the rendering of a 404.html', `if (url.startsWith('/it/')) throw new Error('down'); return { html: '' };`, '/it/']
    ])('names the route of a page failing by %s, and stops', async (_, body, route) => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `
        export function render(url) { ${body} }
        export const routes = [{ path: '' }, { path: 'about' }, { path: 'it', children: [{ path: '**' }] }];
      `);
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(error).toHaveBeenCalledExactlyOnceWith('✖  The page of the route %s cannot be written: fix its error, below.', expect.stringMatching(`^${route}`), expect.any(Error));
      expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
    });

    it('lists the pages answering 2xx for the server, and hides from it the redirect pages, the pages answering 4xx and each 404.html', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry(`
        export const routes = [{ path: '' }, { path: 'old' }, { path: 'gone' }, { path: 'users/:id' }, { path: 'it', load() {}, children: [{ path: '**' }] }, { path: '**' }];
        export const prerenderParams = { '/users/:id': () => [{ id: '1' }] };
      `);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readManifest()).toEqual({
        pages: { '/': { file: 'index.html' }, '/users/1': { file: 'users/1/index.html' } },
        hidden: ['old/index.html', 'gone/index.html', 'it/index.html', 'it/404.html', '404.html']
      });
      expect(console.log).toHaveBeenLastCalledWith(`✔  2 page(s) → ${join(projectDir, 'dist', 'server', 'prerendered.json')}`);
    });

    it('exits when the entry exports no route table with "prerender": true', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true } }));
      writeEntry('export const routes = {};');
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(error).toHaveBeenCalledWith('✖  src/entry-server does not export routes, which "prerender": true reads: export the route table of the application.');
    });
  });

  describe('with a sitemap or the redirects of the host', () => {
    /**
     * An entry answering `/old` and `/shop` with a redirect, `/gone` with a 404 and any other path with its page.
     */
    const ENTRY = `export function render(url) {
      if (url === '/old') return { html: '', status: 301, location: '/about' };
      if (url.startsWith('/shop')) return { html: '', status: 302, location: 'https://shop.example.com/' };
      if (url === '/gone') return { html: '<app-root>gone</app-root>', status: 404 };
      if (url === '/broken') return { html: '', status: 302, location: '/a b' };
      return \`<app-root>\${url}</app-root>\`;
    }`;

    beforeEach(() => {
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), ENTRY);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    it('writes sitemap.xml with the pages written, but the redirects and the ones answering an error', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/about', '/old', '/gone'], sitemap: 'https://example.com' } }));

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readFileSync(join(projectDir, 'dist', 'client', 'sitemap.xml'), 'utf-8')).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/about</loc></url>
</urlset>
`);
      // Without the redirects of the host, a redirect stays a page sending there
      expect(readFileSync(join(projectDir, 'dist', 'client', 'old', 'index.html'), 'utf-8')).toContain('/about');
      expect(existsSync(join(projectDir, 'dist', 'client', '_redirects'))).toBe(false);
      // The server serves sitemap.xml as a file of the build
      expect(readManifest()).toEqual({ pages: { '/': { file: 'index.html' }, '/about': { file: 'about/index.html' } }, hidden: ['old/index.html', 'gone/index.html'] });
    });

    it('leaves out of sitemap.xml the pages asking not to be indexed, with their robots meta, the one of the template or a header', async () => {
      const list = async (): Promise<string[]> => {
        await prerenderCommand().parseAsync([], { from: 'user' });
        return [...readFileSync(join(projectDir, 'dist', 'client', 'sitemap.xml'), 'utf-8').matchAll(/<loc>https:\/\/example\.com(.*?)<\/loc>/g)].map(([, path]) => path);
      };
      const pages = {
        '/': {},
        '/meta': { meta: [{ name: 'Robots', content: 'NOINDEX, follow' }] },
        '/none': { meta: [{ name: 'robots', content: 'none' }] },
        '/follow': { meta: [{ name: 'robots', content: 'index, nofollow' }, { name: 'description', content: 'noindex' }] },
        '/header': { headers: { 'X-Robots-Tag': 'nofollow, noindex' } },
        '/headers': { headers: { 'x-robots-tag': ['nofollow', 'noindex'] } },
        '/crawler': { headers: { 'x-robots-tag': 'somebot: noindex', 'x-other': 'noindex' } },
        '/bare': { html: '<meta name="robots">' }
      };
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: Object.keys(pages), sitemap: 'https://example.com' } }));
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export const render = url => ({ html: '<app-root></app-root>', ...(${JSON.stringify(pages)})[url] });`);
      expect(await list()).toEqual(['/', '/follow', '/crawler', '/bare']);

      // A template asking it for the whole site, but the page saying otherwise
      writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<head><meta name="robots" content="noindex"></head><body><!--xd-ssr--></body>');
      expect(await list()).toEqual(['/follow']);
    });

    it('writes the redirects into _redirects, after the rules the build holds, and no page for them', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/old', '/shop?ref=home'], redirects: '_redirects' } }));
      writeFileSync(join(projectDir, 'dist', 'client', '_redirects'), '/legacy /about 301');

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readFileSync(join(projectDir, 'dist', 'client', '_redirects'), 'utf-8')).toBe('/legacy /about 301\n/old /about 301\n/shop https://shop.example.com/ 302\n');
      expect(existsSync(join(projectDir, 'dist', 'client', 'old'))).toBe(false);
      expect(existsSync(join(projectDir, 'dist', 'client', 'shop'))).toBe(false);
      expect(existsSync(join(projectDir, 'dist', 'client', 'sitemap.xml'))).toBe(false);
    });

    it('writes the redirects into redirects.json', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/old'], redirects: 'json' } }));

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(JSON.parse(readFileSync(join(projectDir, 'dist', 'client', 'redirects.json'), 'utf-8'))).toEqual([{ from: '/old', to: '/about', status: 301 }]);
      expect(readManifest()).toEqual({ pages: {}, hidden: ['redirects.json'] });
    });

    it('writes the redirect of the root as a page too, in place of the index.html of the build', async () => {
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), 'export function render(url) { return url === \'/\' ? { html: \'\', status: 302, location: \'/en\' } : `<app-root>${url}</app-root>`; }');
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/en'], redirects: '_redirects' } }));

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readFileSync(join(projectDir, 'dist', 'client', '_redirects'), 'utf-8')).toBe('/ /en 302\n');
      expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).not.toContain('<!--xd-ssr-->');
      expect(readFileSync(join(projectDir, 'dist', 'client', 'index.html'), 'utf-8')).toContain('/en');
      // The server answers the redirects itself, rendering them
      expect(readManifest()).toEqual({ pages: { '/en': { file: 'en/index.html' } }, hidden: ['index.html', '_redirects'] });
    });

    it.each([
      [{ sitemap: 'https://example.com' }, '/sitemap.xml'],
      [{ redirects: '_redirects' }, '/_redirects/old'],
      [{ redirects: 'json' }, '/redirects.json']
    ])('exits, writing no page, on a route named after a file it writes with %j', async (options, route) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/about', route], ...options } }));

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(error).toHaveBeenCalledWith(`✖  The route ${route} names a file xd prerender writes (sitemap.xml, or the redirects of the host): write the path of a page of the application.`);
      expect(existsSync(join(projectDir, 'dist', 'client', 'about'))).toBe(false);
    });

    it('writes no file of redirects when no route redirects', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/'], redirects: 'json' } }));

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(existsSync(join(projectDir, 'dist', 'client', 'redirects.json'))).toBe(false);
    });

    it('exits on a redirect a line of _redirects cannot hold, which redirects.json takes as it is', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(process, 'exit').mockImplementation(code => {
        if (code) {
          throw new Error('process.exit called');
        }

        return undefined as never;
      });
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/broken'], redirects: '_redirects' } }));

      await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');

      expect(error).toHaveBeenCalledWith('✖  The redirect of the route /broken to "/a b" cannot be a line of _redirects: it holds a space or a line break, or its path reads there as a pattern (*, :name). Encode the URL it redirects to, or leave the route out.');
      expect(existsSync(join(projectDir, 'dist', 'client', '_redirects'))).toBe(false);

      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/broken'], redirects: 'json' } }));
      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(JSON.parse(readFileSync(join(projectDir, 'dist', 'client', 'redirects.json'), 'utf-8'))).toEqual([{ from: '/broken', to: '/a b', status: 302 }]);
    });
  });

  describe('the pages the server answers', () => {
    it('lists each page at its route, its query string kept, with its status when not 200 and its headers', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/en/guide', '/search?q=tea', '/team'] } }));
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export function render(url) {
        if (url === '/en/guide') return { html: '<guide-page></guide-page>', status: 203, headers: { 'Cache-Control': 'max-age=300', Vary: ['Accept-Language', 'Cookie'] } };
        if (url === '/team') return { html: '<team-page></team-page>', status: 200, headers: {} };
        return \`<app-root>\${url}</app-root>\`;
      }`);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readManifest()).toEqual({
        pages: {
          '/': { file: 'index.html' },
          '/en/guide': { file: 'en/guide/index.html', status: 203, headers: { 'Cache-Control': 'max-age=300', Vary: ['Accept-Language', 'Cookie'] } },
          '/search?q=tea': { file: 'search/index.html' },
          '/team': { file: 'team/index.html' }
        },
        hidden: []
      });
    });

    it('leaves out the cookies a page sets, whatever the case of the name, with a warning: the server would send them to every visitor', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/account'] } }));
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export function render(url) {
        if (url === '/account') return { html: '', headers: { 'set-cookie': ['sid=1', 'csrf=2'], 'X-Robots-Tag': 'noindex' } };
        return { html: '', headers: { 'Set-Cookie': 'theme=dark' } };
      }`);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readManifest()).toEqual({
        pages: { '/': { file: 'index.html' }, '/account': { file: 'account/index.html', headers: { 'X-Robots-Tag': 'noindex' } } },
        hidden: []
      });
      expect(warn).toHaveBeenCalledWith('⚠  The route / sets a cookie while prerendered: the server would send it to every visitor; it is left out.');
      expect(warn).toHaveBeenCalledWith('⚠  The route /account sets a cookie while prerendered: the server would send it to every visitor; it is left out.');
      // The page is written all the same
      expect(existsSync(join(projectDir, 'dist', 'client', 'account', 'index.html'))).toBe(true);
    });

    it('hides from the server a page answering a status out of 2xx that is no redirect', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/choices', '/early'] } }));
      writeFileSync(join(projectDir, 'dist', 'server', 'entry-server.js'), `export function render(url) {
        return { html: '', status: url === '/choices' ? 300 : 103, headers: { 'Set-Cookie': 'sid=1' } };
      }`);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readManifest()).toEqual({ pages: {}, hidden: ['choices/index.html', 'early/index.html'] });
      // The server renders them, with the request: their headers are not recorded
      expect(warn).not.toHaveBeenCalled();
    });

    it('writes prerendered.json into the folder of the build of the server, empty when no page is written', async () => {
      writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', outDir: 'build/server', prerender: [] } }));
      mkdirSync(join(projectDir, 'build', 'server'), { recursive: true });

      await prerenderCommand().parseAsync([], { from: 'user' });

      expect(readManifest('build', 'server', 'prerendered.json')).toEqual({ pages: {}, hidden: [] });
      expect(existsSync(join(projectDir, 'dist', 'server', 'prerendered.json'))).toBe(false);
      expect(console.log).toHaveBeenCalledWith(`✔  0 page(s) → ${join(projectDir, 'build', 'server', 'prerendered.json')}`);
    });
  });
});

describe('prerenderCommand() of a project with i18n', () => {
  const I18N = { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } };

  /**
   * Creates the builds the mock of `buildProject` gives for a language: its `index.html` and its entry.
   */
  function mockLocaleBuilds(): void {
    vi.mocked(buildProject).mockImplementation(async (_report, build) => {
      const locale = build as LocaleBuild;
      const client = locale.outDir;
      const server = locale.serverOutDir!;
      mkdirSync(client, { recursive: true });
      mkdirSync(server, { recursive: true });
      writeFileSync(join(client, 'index.html'), `<html lang="${locale.locale}"><body><!--xd-ssr--></body></html>`);
      writeFileSync(join(server, 'entry-server.js'), 'export function render(url) { return { html: `<app-root>${url}</app-root>`, status: url.endsWith("/missing") ? 404 : 200 }; }\nexport const routes = [];');
      return join(server, 'entry-server.js');
    });
  }

  beforeEach(() => {
    vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), base: '/', build: { outDir: '../dist/client' } } as unknown as Awaited<ReturnType<typeof resolveConfig>>);
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/about'] }, i18n: I18N }));
    vi.mocked(spawn).mockReset();
    mockLocaleBuilds();
  });

  /**
   * Makes the processes the command starts end.
   *
   * @param codes - The exit code of each, in order; `'error'` makes one fail to start, `null` ends it on a signal.
   */
  function mockChildren(...codes: (number | null | 'error')[]): void {
    for (let i = 0; i < codes.length; i++) {
      vi.mocked(spawn).mockImplementationOnce((() => {
        const child = new EventEmitter();
        queueMicrotask(() => codes[i] === 'error' ? child.emit('error', new Error('spawn failed')) : child.emit('exit', codes[i]));
        return child;
      }) as unknown as typeof spawn);
    }
  }

  it('prerenders one language in this process, below its base, writing its pages without the prefix and naming them with it', async () => {
    await prerenderCommand().parseAsync(['--locale', 'IT'], { from: 'user' });

    expect(spawn).not.toHaveBeenCalled();
    expect(buildProject).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ locale: 'it', base: '/it/' }));
    expect(readFileSync(join(projectDir, 'dist', 'it', 'client', 'index.html'), 'utf-8')).toBe('<html lang="it"><body><app-root>/it/</app-root></body></html>');
    expect(readFileSync(join(projectDir, 'dist', 'it', 'client', 'about', 'index.html'), 'utf-8')).toBe('<html lang="it"><body><app-root>/it/about</app-root></body></html>');
    expect(readManifest('dist', 'it', 'server', 'prerendered.json')).toEqual({
      pages: { '/it/': { file: 'index.html' }, '/it/about': { file: 'about/index.html' } },
      hidden: []
    });
    // One language alone: the other builds are not touched
    expect(existsSync(join(projectDir, 'dist', 'en'))).toBe(false);
    expect(existsSync(join(projectDir, 'dist', 'i18n.json'))).toBe(true);
  });

  it('names the sitemap pages with the prefix of the language', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/about'], sitemap: 'https://example.com' }, i18n: I18N }));

    await prerenderCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'it', 'client', 'sitemap.xml'), 'utf-8')).toContain('https://example.com/it/about');
  });

  it('prerenders every language, one process each, then writes the manifest of the languages', async () => {
    mockChildren(0, 0);

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(buildProject).not.toHaveBeenCalled();
    expect(spawn).toHaveBeenCalledTimes(2);
    const [command, args, options] = vi.mocked(spawn).mock.calls[0] as unknown as [string, string[], unknown];
    expect(command).toBe(process.execPath);
    expect(args.slice(-3)).toEqual(['prerender', '--locale', 'en']);
    expect(vi.mocked(spawn).mock.calls[1][1]).toEqual(expect.arrayContaining(['--locale', 'it']));
    expect(options).toEqual({ stdio: 'inherit' });
    expect(readManifest('dist', 'i18n.json')).toEqual({ sourceLocale: 'en', locales: ['en', 'it'], base: '/' });
    expect(process.exitCode).toBeUndefined();
  });

  it.each([[1], [null], ['error' as const]])('stops at the first language failing (%s), writing no manifest of the languages', async code => {
    mockChildren(code, 0);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(spawn).toHaveBeenCalledTimes(1);
    expect(existsSync(join(projectDir, 'dist', 'i18n.json'))).toBe(false);
    expect(process.exitCode).toBe(1);
    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
    process.exitCode = undefined;
  });

  it('refuses a language of no project', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await prerenderCommand().parseAsync(['--locale', 'de'], { from: 'user' });

    expect(error).toHaveBeenCalledWith(expect.stringContaining('de is not a language of the project'));
    expect(buildProject).not.toHaveBeenCalled();
    process.exitCode = undefined;
  });

  it('renders the 404 page and the redirects of a language below its base, writing their files without the prefix', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: true, redirects: '_redirects' }, i18n: I18N }));
    vi.mocked(buildProject).mockImplementation(async (_report, build) => {
      const locale = build as LocaleBuild;
      mkdirSync(locale.outDir, { recursive: true });
      mkdirSync(locale.serverOutDir!, { recursive: true });
      writeFileSync(join(locale.outDir, 'index.html'), '<body><!--xd-ssr--></body>');
      writeFileSync(join(locale.serverOutDir!, 'entry-server.js'), `
        export const routes = [{ path: '' }, { path: 'old', redirectTo: '/about' }, { path: '**' }];
        export function render(url) {
          if (url === '/it/old') return { html: '', status: 302, location: '/it/' };
          if (url === '/it/') return { html: '<home-page></home-page>' };
          return { html: '<missing-page>' + url + '</missing-page>', status: 404 };
        }`);
      return join(locale.serverOutDir!, 'entry-server.js');
    });

    await prerenderCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(readFileSync(join(projectDir, 'dist', 'it', 'client', '404.html'), 'utf-8')).toBe('<body><missing-page>/it/__xd-not-found__</missing-page></body>');
    expect(readFileSync(join(projectDir, 'dist', 'it', 'client', '_redirects'), 'utf-8')).toContain('/it/old /it/ 302');
    expect(readManifest('dist', 'it', 'server', 'prerendered.json')).toEqual({
      pages: { '/it/': { file: 'index.html' } },
      hidden: expect.arrayContaining(['404.html', '_redirects'])
    });
  });
});

describe('prerenderCommand() of a project with i18n in the mode runtime', () => {
  /**
   * Writes the `xaendar.json` of a project speaking English and Italian, and the build the mock of `buildProject` gives.
   *
   * @param ssr - What its `ssr` section adds.
   * @param url - Whether the paths tell the language.
   * @param head - What the `index.html` of the build starts with.
   */
  function configure(ssr: object, url: 'prefix' | 'none' = 'prefix', head = ''): void {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({
      ssr: { entry: 'src/entry-server', ...ssr },
      i18n: { mode: 'runtime', url, sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } }
    }));
    vi.mocked(buildProject).mockImplementation(async (_report, build) => {
      const { clientDir, serverDir, locales } = build as RuntimeBuildPlan;
      for (const locale of url === 'prefix' ? locales : ['']) {
        mkdirSync(join(clientDir, locale), { recursive: true });
        writeFileSync(join(clientDir, locale, 'index.html'), `${head}<body class="${locale}"><!--xd-ssr--></body>`);
      }

      writeFileSync(join(serverDir!, 'entry-server.js'), `
        export const routes = [{ path: '' }, { path: 'about' }, { path: 'old', redirectTo: '/about' }, { path: '**' }];
        export async function render(url, request, { locale, base }) {
          const path = base ? url.slice(base.length) : url.slice(1);
          if (path === 'old') return { html: '', status: 302, location: (base ?? '/') + 'about' };
          return { html: '<p>' + [url, request, locale, base].join(' ') + '</p>', status: ['', 'about', 'app/about'].includes(path) ? 200 : 404 };
        }`);
      return join(serverDir!, 'entry-server.js');
    });
  }

  /**
   * Reads a page of the build of the browser.
   *
   * @param path - Its path from the build.
   * @returns Its content.
   */
  function readPage(...path: string[]): string {
    return readFileSync(join(projectDir, 'dist', 'client', ...path), 'utf-8');
  }

  beforeEach(() => {
    vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), base: '/app/', build: { outDir: '../dist/client' } } as unknown as Awaited<ReturnType<typeof resolveConfig>>);
  });

  it('builds once and renders the routes of each language in this process, given its locale and its base', async () => {
    configure({ prerender: ['/', '/about'], sitemap: 'https://example.com' });

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(spawn).not.toHaveBeenCalled();
    expect(buildProject).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ mode: 'runtime' }));
    expect(readPage('en', 'index.html')).toBe('<body class="en"><p>/app/en/  en /app/en/</p></body>');
    expect(readPage('it', 'index.html')).toBe('<body class="it"><p>/app/it/  it /app/it/</p></body>');
    expect(readPage('it', 'about', 'index.html')).toBe('<body class="it"><p>/app/it/about  it /app/it/</p></body>');
    expect(readManifest()).toEqual({
      pages: {
        '/app/en/': { file: 'en/index.html' },
        '/app/en/about': { file: 'en/about/index.html' },
        '/app/it/': { file: 'it/index.html' },
        '/app/it/about': { file: 'it/about/index.html' }
      },
      hidden: []
    });
    expect(readPage('sitemap.xml').match(/<loc>.*?<\/loc>/g)).toEqual(['/en/', '/en/about', '/it/', '/it/about'].map(path => `<loc>https://example.com/app${path}</loc>`));
    expect(readManifest('dist', 'i18n.json')).toEqual({ sourceLocale: 'en', locales: ['en', 'it'], base: '/app/', mode: 'runtime', url: 'prefix' });
    expect(vi.mocked(console.log).mock.calls.map(([line]) => line as string).filter(line => line.startsWith('●'))).toEqual(['●  en: prerendering', '●  it: prerendering']);
  });

  it('writes the 404 page of each language in its folder, and the redirects of them all in one file', async () => {
    configure({ prerender: true, redirects: '_redirects' });

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readPage('en', '404.html')).toContain('/app/en/__xd-not-found__');
    expect(readPage('it', '404.html')).toBe('<body class="it"><p>/app/it/__xd-not-found__  it /app/it/</p></body>');
    expect(readPage('_redirects')).toBe('/app/en/old /app/en/about 302\n/app/it/old /app/it/about 302\n');
    expect(readManifest()).toMatchObject({ hidden: ['_redirects', 'en/404.html', 'it/404.html'] });
  });

  it('writes the pages of the source language alone when the languages share their URLs, saying so', async () => {
    configure({ prerender: ['/', '/about'] }, 'none');

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readPage('index.html')).toBe('<body class=""><p>/  en </p></body>');
    expect(readManifest()).toEqual({ pages: { '/': { file: 'index.html' }, '/about': { file: 'about/index.html' } }, hidden: [] });
    expect(console.log).toHaveBeenCalledWith('●  en: prerendering this language only, the source one: every language has the same URLs ("url": "none"), the server or the browser renders the others');
  });

  it('renders the pages of languages sharing their URLs below the <base href> of index.html', async () => {
    configure({ prerender: ['/about'] }, 'none', '<base href="/app/">');

    await prerenderCommand().parseAsync([], { from: 'user' });

    expect(readPage('about', 'index.html')).toContain('<p>/app/about  en </p>');
    expect(readManifest()).toMatchObject({ pages: { '/app/about': { file: 'about/index.html' } } });
  });

  it('refuses a language asked for, building nothing', async () => {
    configure({});
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await prerenderCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('--locale it: the project speaks every language in one build'));
    expect(buildProject).not.toHaveBeenCalled();
    process.exitCode = undefined;
  });
});
