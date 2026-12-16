import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  resolveConfig: vi.fn()
}));

vi.mock('../../utils/build-project/build-project.utils', () => ({
  buildProject: vi.fn()
}));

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
    expect(resolveConfig).toHaveBeenCalledWith({}, 'build', 'production');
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

  it('exits when the index.html of the build holds no outlet, rendering no page', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: ['/', '/team'] } }));
    writeFileSync(join(projectDir, 'dist', 'client', 'index.html'), '<body><app-root></app-root></body>');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(prerenderCommand().parseAsync([], { from: 'user' })).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  ${join(projectDir, 'dist', 'client', 'index.html')} holds no <!--xd-ssr-->: write it where the page renders its root component.`);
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
});
