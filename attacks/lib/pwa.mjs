import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { build } from 'vite';
import { ROOT, WORK } from './project.mjs';

/**
 * The types of the files served.
 */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

/**
 * Builds a release of a small application usable offline, whose service worker comes from `@xaendar/pwa`.
 *
 * It shows its version, asks `theme.js`, which no release changes, and gives `window.work()`, which answers what its
 * worker says, or `blocked`.
 *
 * @param version - What the page shows. The same one gives the same page and the same scripts.
 * @param notes - The content of a file no page shows, which makes a release of its own.
 * @returns The folder of the build.
 */
export async function buildOffline(version, notes = version) {
  const { pwa } = await import('@xaendar/pwa/vite');
  // N.B. Deliberate: one folder for every release, since the names of the files depend on it
  const project = join(WORK, 'offline');
  const outDir = join(WORK, `offline-${version}-${notes}`);
  await rm(project, { recursive: true, force: true });
  const files = {
    'index.html': `<!doctype html><title>${version}</title><p id="version"></p><p id="user">USER</p><script src="/theme.js"></script><script type="module" src="/main.js"></script>`,
    'main.js': `import { registerServiceWorker } from '@xaendar/pwa';
      registerServiceWorker();
      document.querySelector('#version').textContent = '${version}';
      window.work = () => new Promise(resolve => {
        const worker = new Worker(new URL('./work.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = () => resolve('blocked');
      });`,
    'work.js': "fetch('/notes.json').then(() => postMessage('works'));",
    'public/theme.js': 'window.theme = "light";',
    'public/notes.json': JSON.stringify(notes)
  };
  for (const [name, content] of Object.entries(files)) {
    const path = join(project, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }

  await build({
    root: project,
    configFile: false,
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
    resolve: { alias: { '@xaendar/pwa': join(ROOT, 'node_modules/@xaendar/pwa/dist/xaendar-pwa.js') } },
    plugins: [pwa({ manifest: false })]
  });
  return outDir;
}

/**
 * Serves a release as a host does, with the tags of its files.
 *
 * @param folder - The folder of the release.
 * @returns The site: its origin, what stops it, and what an attack changes while it runs: the `folder`, the `headers` of
 * each answer and `answer`, called first with the request, which gives the status, the headers and the body of an answer
 * of its own, or nothing.
 */
export async function serveOffline(folder) {
  const site = { folder, headers: {}, answer: undefined };
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const own = await site.answer?.(request, pathname);
    if (own) {
      response.writeHead(own.status ?? 200, own.headers).end(own.body);
      return;
    }

    const file = pathname === '/' ? 'index.html' : pathname;
    const content = await readFile(join(site.folder, file)).catch(() => undefined);
    if (!content) {
      response.writeHead(404).end();
      return;
    }

    const etag = `"${createHash('sha1').update(content).digest('hex')}"`;
    if (request.headers['if-none-match'] === etag) {
      // As many hosts do, without the headers of the page
      response.writeHead(304, { ETag: etag }).end();
      return;
    }

    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'text/plain', ETag: etag, ...site.headers }).end(content);
  });
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  site.origin = `http://localhost:${server.address().port}`;
  site.stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return site;
}
