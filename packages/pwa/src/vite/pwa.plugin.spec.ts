import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, createLogger, createServer, type InlineConfig } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { PwaOptions } from '../types/pwa-options.type';
import type { WorkerConfig } from '../types/worker-config.type';
import { pwa } from './index';

const MANIFEST = JSON.stringify({ name: 'App', start_url: '.', display: 'standalone', icons: [{ src: 'icon.svg', sizes: 'any' }] });

const FILES: Record<string, string> = {
  'index.html': '<!DOCTYPE html><html><head><script type="module" src="./main.js"></script></head><body></body></html>',
  'main.js': 'console.log(typeof __PWA_SERVICE_WORKER__ === "undefined" ? "none" : __PWA_SERVICE_WORKER__); import("./lazy.js").then(console.log);',
  'lazy.js': 'export const lazy = 1;',
  'public/manifest.webmanifest': MANIFEST,
  'public/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'public/robots.txt': 'User-agent: *',
  'public/.well-known/app.json': '{}',
  'public/images/a.png': 'a'
};

/** Writes a project in a temporary folder, removed once the test ends. */
function project(files: Record<string, string> = {}): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-pwa-')));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  for (const [path, text] of Object.entries({ ...FILES, ...files })) {
    if (text) {
      mkdirSync(join(dir, dirname(path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  }

  return dir;
}

/** Builds a project, giving the config its worker reads and what the build printed. */
async function run(root: string, options?: PwaOptions, config: InlineConfig = {}) {
  const customLogger = createLogger('silent');
  const printed = new Array<string>();
  customLogger.warn = message => void printed.push(message);
  customLogger.info = message => void printed.push(message);
  await build({ root, configFile: false, customLogger, plugins: [pwa(options)], ...config });
  const read = (path: string) => readFileSync(join(root, 'dist', path), 'utf-8');
  return {
    read,
    worker: () => JSON.parse(/^const __PWA_CONFIG__=(.*);$/m.exec(read('service-worker.js'))![1]) as WorkerConfig,
    printed: printed.filter(message => message.startsWith('[pwa]'))
  };
}

/** The names of the options each `build` was given, before Vite 8 adds its own to them. */
const bundlerOptions = vi.hoisted(() => new Array<string[]>());

vi.mock('vite', async importOriginal => {
  const vite = await importOriginal<typeof import('vite')>();
  return {
    ...vite,
    build: (config: InlineConfig) => {
      bundlerOptions.push(Object.keys(config.build ?? {}).filter(name => name.endsWith('Options')));
      return vite.build(config);
    }
  };
});

describe('pwa', () => {
  it('writes a worker with the files the application needs, which the page registers', async () => {
    const { worker, read, printed } = await run(project());
    const { files, version, ...config } = worker();
    expect(Object.keys(files).map(url => url.replace(/-[\w-]{8}\./, '-#.'))).toEqual(['assets/index-#.js', 'assets/lazy-#.js', 'icon.svg', 'images/a.png', './', 'manifest.webmanifest']);
    expect(config).toEqual({ lazy: {}, assets: ['assets/'], pages: 'shell', serverPaths: [], excludedPages: [] });
    expect(version).toMatch(/^[\w+/]{12}$/);
    expect(read(Object.keys(files)[0])).toContain('/service-worker.js');
    expect(read('index.html')).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(printed).toEqual([expect.stringMatching(/^\[pwa\] service-worker\.js stores 6 files \(\d+ kB\)/)]);
  });

  it('bundles the worker with the options Vite 6 and 7 read too', async () => {
    await run(project());
    expect(bundlerOptions.at(-1)).toEqual(['rollupOptions']);
  });

  it('names a version after its files and its worker', async () => {
    const root = project();
    const version = async () => (await run(root)).worker().version;
    const first = await version();
    expect(await version()).toBe(first);
    writeFileSync(join(root, 'service-worker.js'), 'self.addEventListener("push", () => console.log("push"));');
    const second = await version();
    expect(second).not.toBe(first);
    expect(readFileSync(join(root, 'dist/service-worker.js'), 'utf-8')).toContain('push');
    writeFileSync(join(root, 'public/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" id="b"/>');
    expect(await version()).not.toBe(second);
  });

  it('follows the base, the paths of the server and the files left out', async () => {
    const root = project({ 'mine.ts': 'const text: string = "mine"; self.addEventListener("sync", () => console.log(text));', 'public/big.png': 'x'.repeat(2_100_000) });
    const { worker, read, printed } = await run(root, { exclude: ['images/**'], serverPaths: ['auth/**'], worker: 'mine.ts' }, { base: '/app/', build: { assetsDir: '' } });
    const { files, assets, serverPaths } = worker();
    expect([assets, serverPaths]).toEqual([[''], ['^auth(?:/.*)?$']]);
    expect(Object.keys(files)).not.toContain('images/a.png');
    expect(read('index.html')).toContain('href="/app/manifest.webmanifest"');
    expect(read(Object.keys(files).find(url => url.startsWith('index-'))!)).toContain('/app/service-worker.js');
    expect(read('service-worker.js')).toContain('mine');
    expect(printed[0]).toBe('[pwa] Every visitor downloads big.png in advance (2.1 MB): add it to "lazy" to store it the first time it is used, to "exclude" to leave it to the network, to "include" if the application needs it to open.');
  });

  it('gives the module of the project the constants and the variables of the environment the pages have', async () => {
    const root = project({ '.env': 'APP_KEY=key-of-env', 'service-worker.ts': 'console.log(__API__, __CLIENT__, import.meta.env.APP_KEY);' });
    const { read } = await run(root, undefined, { envPrefix: 'APP_', define: { __API__: '"https://api.test"' }, environments: { client: { define: { __CLIENT__: '"client"' } } } });
    const code = read('service-worker.js');
    for (const value of ['https://api.test', 'client', 'key-of-env']) {
      expect(code).toMatch(new RegExp(`["'\`]${value}["'\`]`));
    }

    expect(code).not.toMatch(/__API__|__CLIENT__/);
  });

  it('registers the worker below the base as Vite resolves it', async () => {
    const root = project();
    for (const [base, url] of [['/app', '/app/'], ['app', '/app/'], ['', '../'], ['./', '../'], ['../app', '/']]) {
      const { worker, read } = await run(root, undefined, { base });
      expect(read(Object.keys(worker().files).find(path => path.startsWith('assets/index-'))!)).toMatch(new RegExp(`["'\`]${url.replaceAll('.', '\\.')}service-worker\\.js`));
    }
  });

  it('registers the worker from the module when the base is relative, since the page may be in a folder', async () => {
    const root = project();
    const script = async (entryFileNames: string, build: InlineConfig['build'] = {}) => (await run(root, undefined, {
      base: './', build: { ...build, rolldownOptions: { output: { entryFileNames, ...build.rolldownOptions?.output } } }
    })).read(entryFileNames);
    expect(await script('main.js')).toMatch(/new URL\([`"]\.\/service-worker\.js[`"],import\.meta\.url\)\.href/);
    expect(await script('js/app/main.js')).toMatch(/new URL\([`"]\.\.\/\.\.\/service-worker\.js[`"],import\.meta\.url\)\.href/);
    // Neither has an `import.meta.url` to rely on
    for (const build of [{ ssr: 'main.js' }, { rolldownOptions: { output: { format: 'iife' } } }] as const) {
      const code = await script('js/main.js', build);
      expect(code).toMatch(/[`"]\.\/service-worker\.js[`"]/);
      expect(code).not.toContain('import.meta');
    }
  });

  it('refuses the files on another origin, but to remove the worker', async () => {
    const root = project();
    for (const base of ['https://cdn.test/app/', '//cdn.test/']) {
      await expect(run(root, undefined, { base })).rejects.toThrow(`on the origin of the pages, not on ${base}`);
    }

    const sendTo = (folder: string) => ({ experimental: { renderBuiltUrl: (path: string) => `${folder}${path}` } });
    await expect(run(root, undefined, sendTo('https://cdn.test/'))).rejects.toThrow('not on https://cdn.test/assets/');
    expect((await run(root, undefined, sendTo('/'))).worker().pages).toBe('shell');

    const cdn = { base: 'https://cdn.test/' };
    expect((await run(root, { remove: true }, cdn)).read('service-worker.js')).toContain('unregister');
    expect((await run(root, undefined, { ...cdn, build: { ssr: 'main.js' } })).printed).toEqual([]);
  });

  it('refuses a worker in a folder, below which it would look for the files', async () => {
    const root = project();
    for (const options of [{ file: 'sw/worker.js' }, { file: 'sw\\worker.js' }, { file: '/worker.js', remove: true }]) {
      await expect(run(root, options)).rejects.toThrow(`The "file" of the plugin pwa is a name, not ${options.file}`);
    }
  });

  it('tells the folders the files of the build are in, whatever their names', async () => {
    const output = { entryFileNames: 'js/[name]-[hash].js', chunkFileNames: 'js/lazy parts/[name]-[hash].js' };
    const { worker } = await run(project(), undefined, { build: { rolldownOptions: { output } } });
    expect(worker().assets).toEqual(['js/', 'js/lazy%20parts/']);
  });

  it.each(['offline.html', '/offline.html', './offline.html'])('stores no page of the server but the offline one, written as %s', async written => {
    const root = project({ 'public/offline.html': '<p>offline</p>', 'public/about.html': '<p>about</p>' });
    const { files, pages, offline } = (await run(root, { pages: 'network', offline: written })).worker();
    expect([pages, offline]).toEqual(['network', 'offline.html']);
    expect(Object.keys(files).filter(url => url.endsWith('.html') || url === './')).toEqual(['offline.html']);
  });

  it('knows a file by its extension in capitals too', async () => {
    const root = project({ 'public/LOGO.PNG': 'logo', 'public/PAGE.HTML': 'page' });
    const stored = async (options: PwaOptions) => Object.keys((await run(root, options)).worker().files).filter(url => /LOGO|PAGE/.test(url));
    expect(await stored({})).toEqual(['LOGO.PNG', 'PAGE.HTML']);
    expect(await stored({ pages: 'network' })).toEqual(['LOGO.PNG']);
    expect((await run(root, { exclude: ['PAGE.HTML'] })).worker().excludedPages).toEqual(['PAGE.HTML']);
  });

  it('stores the files of any type "include" names, but the ones "exclude" does and what no host serves', async () => {
    const root = project({
      'public/models/a.glb': 'a', 'public/models/old.glb': 'old', 'public/guide.pdf': 'pdf', 'public/_headers': 'h', 'public/docs/LICENSE': 'mit', 'public/about.html': 'about'
    });
    const stored = async (options: PwaOptions) => Object.keys((await run(root, options)).worker().files).filter(url => !/^(?:assets|images)\/|^icon|^manifest/.test(url));
    expect(await stored({})).toEqual(['about.html', './']);
    expect(await stored({ include: ['models/**', '**/*.pdf'], exclude: ['models/old.glb'] })).toEqual(['about.html', 'guide.pdf', './', 'models/a.glb']);
    // Neither the worker itself nor `_headers` and `.well-known`
    expect(await stored({ include: ['**'] })).toEqual(['about.html', 'docs/LICENSE', 'guide.pdf', './', 'models/a.glb', 'models/old.glb', 'robots.txt']);
    expect(await stored({ include: ['**'], pages: 'network', offline: 'about.html', exclude: ['**/*.html', '*.txt'] })).toEqual(['about.html', 'docs/LICENSE', 'guide.pdf', 'models/a.glb', 'models/old.glb']);
  });

  it('takes a large file "include" names as chosen', async () => {
    const root = project({ 'public/big.glb': 'x'.repeat(2_100_000) });
    expect((await run(root, { include: ['*.glb'] })).printed).toEqual([expect.stringContaining('stores 7 files')]);
  });

  it('cuts the files in parts only in a build with "include"', async () => {
    const root = project({ 'public/a.mp3': 'a' });
    expect((await run(root)).read('service-worker.js')).not.toContain('content-range');
    expect((await run(root, { include: ['*.mp3'] })).read('service-worker.js')).toContain('content-range');
  });

  it('tells the files the application may ask for which are not stored', async () => {
    const files = { 'public/words.txt': 'of the site', 'public/sitemap.xml': 'x', 'public/data/words.txt': 'a', 'public/app.js.map': '{}', 'public/app.js.gz': 'z', 'public/_redirects': '/', 'public/a.glb': 'a' };
    const root = project(files);
    const told = async (options?: PwaOptions) => (await run(root, options)).printed.slice(1);
    expect(await told()).toEqual(['[pwa] Not stored, they need the network: a.glb, data/words.txt. Add them to "include" or "lazy" to have them offline, to "exclude" otherwise']);
    expect(await told({ include: ['a.glb'], exclude: ['data/**'] })).toEqual([]);
    for (const name of ['b', 'c', 'd', 'e', 'f']) {
      writeFileSync(join(root, `public/${name}.glb`), name);
    }

    expect(await told()).toEqual([expect.stringContaining('network: a.glb, b.glb, c.glb, d.glb, data/words.txt and 2 more. Add')]);
  });

  it('warns about the patterns of "include" which find no file', async () => {
    const root = project({ 'public/models/a.glb': 'a', 'public/help/a.html': 'help' });
    const warned = async (options: PwaOptions) => (await run(root, options)).printed.filter(message => message.includes('matches no file'));
    const advice = 'write "models/**" for the files of a folder, "**/*.glb" for the ones of a type in any folder.';
    expect(await warned({ include: ['models', '*.glb', 'models/**', 'help/**'], exclude: ['models/**', 'gone/**'] })).toEqual([
      `[pwa] "include" has "models", which matches no file to store: ${advice}`,
      `[pwa] "include" has "*.glb", which matches no file to store: ${advice}`
    ]);
    expect(await warned({ include: ['help/**', 'models/**'], pages: 'network' })).toEqual(['[pwa] "include" has "help/**", which matches no file to store: the pages of the server are never stored.']);
  });

  it('tells the files stored once they are used apart, of any type', async () => {
    const root = project({ 'public/a.glb': 'a', 'public/b.glb': 'b', 'public/help/index.html': 'help', 'public/images/big.png': 'x'.repeat(2_100_000), 'public/images/old.png': 'old' });
    const { worker, printed } = await run(root, { lazy: ['images/**', '*.glb', 'help/**', 'assets/lazy-*'], include: ['**/*.glb'], exclude: ['images/old.png'] });
    const { files, lazy, assets } = worker();
    const names = (list: object) => Object.keys(list).map(url => url.replace(/-[\w-]{8}\./, '-#.'));
    expect(names(files)).toEqual(['assets/index-#.js', 'icon.svg', './', 'manifest.webmanifest']);
    expect(names(lazy)).toEqual(['a.glb', 'assets/lazy-#.js', 'b.glb', 'help/', 'images/a.png', 'images/big.png']);
    expect(lazy['help/']).toMatch(/^[\w+/]{12}$/);
    expect(assets).toEqual(['assets/']);
    // Nobody downloads the large one in advance
    expect(printed).toEqual([expect.stringMatching(/stores 4 files \(\d+ kB\) for the application to open offline, and 6 files \(2101 kB\) once they are used$/)]);
  });

  it('looks for the files stored once they are used among the ones of the version before too', async () => {
    const chunkFileNames = 'parts/[name]-[hash].js';
    expect((await run(project(), { lazy: ['parts/**'] }, { build: { rolldownOptions: { output: { chunkFileNames } } } })).worker().assets).toEqual(['assets/', 'parts/']);
  });

  it('stores the offline page in advance and no other page of the server, whatever "lazy" names', async () => {
    const root = project({ 'public/offline.html': 'offline', 'public/about.html': 'about' });
    const { worker, printed } = await run(root, { pages: 'network', offline: 'offline.html', lazy: ['**', 'about.html'] });
    expect(printed[0]).toContain('stores 1 file (1 kB) for');
    expect(Object.keys(worker().files)).toEqual(['offline.html']);
    expect(Object.keys(worker().lazy).filter(url => /html|^\.\//.test(url))).toEqual([]);
    expect(printed[1]).toBe('[pwa] "lazy" has "about.html", which matches no file to store: the pages of the server are never stored.');
  });

  it('tells the audio and the video which would not play offline', async () => {
    const { printed } = await run(project({ 'public/v/a.mp4': 'a', 'public/v/b.pdf': 'b' }), { lazy: ['v/**'] });
    expect(printed[0]).toMatch(/and 2 files \(1 kB\) once they are used$/);
    expect(printed.slice(1)).toEqual(['[pwa] Stored only if read with fetch(), since <audio> and <video> ask for parts of a file: v/a.mp4. Add them to "include", and not to "lazy", to play them offline']);
  });

  it('opens the page of each folder of a build with none at its root', async () => {
    const { worker } = await run(project({ 'index.html': '', 'public/en/index.html': 'en', 'public/it/index.html': 'it' }), undefined, { build: { rolldownOptions: { input: 'main.js' } } });
    expect([worker().pages, Object.keys(worker().files).filter(url => url.endsWith('/'))]).toEqual(['shell', ['en/', 'it/']]);
  });

  it('tells the pages left out, which the server answers', async () => {
    const root = project({ 'public/about.html': 'about', 'public/admin/index.html': 'admin', 'public/admin/.draft.html': 'draft', 'public/admin/logo.svg': '<svg/>' });
    const { files, excludedPages } = (await run(root, { exclude: ['admin/**', 'about.html'] })).worker();
    expect(excludedPages).toEqual(['about.html', 'admin/']);
    expect(Object.keys(files).filter(url => /about|admin/.test(url))).toEqual([]);
    expect((await run(root, { pages: 'network', exclude: ['admin/**'] })).worker().excludedPages).toEqual([]);
  });

  it('tells only the first page left out of a folder, and the ones a page stored is closer to', async () => {
    const pages = ['reference/index.html', 'reference/a.html', 'reference/deep/b.html', 'reference/deep/index.html', 'reference/help/index.html', 'reference/help/c.html', 'loose/d.html'];
    const root = project(Object.fromEntries(pages.map(path => [`public/${path}`, path])));
    const exclude = ['reference/*.html', 'reference/deep/**', 'reference/help/c.html', 'loose/**'];
    expect((await run(root, { exclude })).worker().excludedPages).toEqual(['loose/d.html', 'reference/', 'reference/help/c.html']);
    const withoutHome = (await run(root, { exclude: ['index.html', ...exclude] })).worker();
    expect(withoutHome.excludedPages).toEqual(['./', 'reference/help/c.html']);
  });

  it('leaves the pages to the server when the build has none', async () => {
    const { worker } = await run(project(), undefined, { build: { rolldownOptions: { input: 'main.js' } } });
    expect(worker().pages).toBe('network');
    await expect(run(project({ 'index.html': '' }), { pages: 'shell' }, { build: { rolldownOptions: { input: 'main.js' } } })).rejects.toThrow('needs an index.html in the build');
  });

  it('refuses options naming files which do not exist', async () => {
    await expect(run(project(), { offline: 'offline.html' })).rejects.toThrow('is for the pages of the server');
    await expect(run(project(), { pages: 'network', offline: 'offline.html' })).rejects.toThrow('Cannot find offline.html, the "offline" page');
    await expect(run(project(), { pages: 'network', offline: 'images' })).rejects.toThrow('Cannot find images, the "offline" page');
    await expect(run(project(), { worker: 'gone.ts' })).rejects.toThrow('the "worker" of the plugin pwa');
  });

  it('warns about what keeps browsers from installing the application', async () => {
    const missing = await run(project({ 'public/manifest.webmanifest': '' }));
    expect(missing.printed[0]).toContain('it does not exist: write it in the public folder');
    expect(missing.read('index.html')).not.toContain('rel="manifest"');
    expect((await run(project({ 'public/manifest.webmanifest': '{}' }))).printed[0]).toContain('  - it has no "name"\n  - it has no "start_url"');
    await expect(run(project({ 'public/manifest.webmanifest': '{' }))).rejects.toThrow('Cannot read manifest.webmanifest');
  });

  it('leaves the manifest to the project', async () => {
    const own = '<!DOCTYPE html><html><head><link rel="manifest" href="./manifest.webmanifest"></head><body></body></html>';
    expect((await run(project({ 'index.html': own }))).read('index.html').match(/rel="manifest"/g)).toHaveLength(1);
    const { printed, read } = await run(project(), { manifest: false });
    expect([printed.length, read('index.html').includes('rel="manifest"')]).toEqual([1, false]);
    expect((await run(project(), { manifest: false }, { publicDir: false })).printed).toHaveLength(1);
  });

  it('writes a worker removing the ones before it, which no page registers', async () => {
    const root = project();
    const { read, printed } = await run(root, { remove: true, file: 'sw.js' });
    expect(read('sw.js')).toContain('unregister');
    expect(read('sw.js')).not.toContain('__PWA_CONFIG__');
    expect(printed).toEqual(['[pwa] sw.js removes the service worker of the versions before this one']);
    expect(read(/assets\/index-[\w-]+\.js/.exec(read('index.html'))![0])).toContain('none');
  });

  it('writes nothing for the server nor for a library', async () => {
    const root = project();
    for (const config of [{ ssr: 'main.js' }, { lib: { entry: 'main.js', formats: ['es' as const], fileName: 'main' } }]) {
      const { read, printed } = await run(root, undefined, { build: config });
      expect(printed).toEqual([]);
      expect(() => read('service-worker.js')).toThrow('ENOENT');
    }
  });

  it.each([undefined, '/manifest.webmanifest'])('links the manifest and registers nothing in development, with %j', async manifest => {
    const plugin = pwa({ manifest });
    const server = await createServer({ root: project(), configFile: false, logLevel: 'silent', server: { middlewareMode: true, ws: false }, plugins: [plugin] });
    onTestFinished(() => server.close());
    expect(await server.transformIndexHtml('/', FILES['index.html'])).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(server.config.define?.['__PWA_SERVICE_WORKER__']).toBeUndefined();
    vi.restoreAllMocks();
  });
});
