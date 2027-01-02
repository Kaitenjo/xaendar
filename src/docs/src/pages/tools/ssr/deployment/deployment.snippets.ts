import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `server.ts` of a new project with a path answered before its pages, shown by the page tools/ssr/deployment and the API
 * reference of common/node.
 */
export const SERVER: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { createRequestHandler, startServer } from '@xaendar/common/node';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const handler = await createRequestHandler({
  dist: resolve(import.meta.dirname, 'dist'),
  fallback: '<my-app-root></my-app-root>'
});

const server = createServer((request, response) => {
  // A path of your own, before the files and the pages
  if (request.url === '/health') {
    response.end('ok');
    return;
  }

  return handler(request, response);
}).setTimeout(60_000);

startServer(server, Number(process.env.PORT ?? 3000));`
};

/**
 * The snippet of the Cloudflare Worker rendering the pages, shown by the page tools/ssr/deployment and the API reference of common.
 */
export const CLOUDFLARE_WORKER: SourceFile = {
  name: 'worker.js',
  lang: 'ts',
  code: `import { createCloudflareHandler } from '@xaendar/common';
import { render } from './dist/server/entry-server.js';
import template from './dist/server/index.html';

export default {
  fetch: createCloudflareHandler({ render, template, fallback: '<my-app-root></my-app-root>' })
};`
};

/**
 * The snippet of the configuration of the Cloudflare Worker, shown by the page tools/ssr/deployment.
 */
export const WRANGLER_CONFIG: SourceFile = {
  name: 'wrangler.jsonc',
  lang: 'json',
  code: `{
  "name": "my-app",
  "main": "worker.js",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "dist/client",
    "html_handling": "drop-trailing-slash"
  }
}`
};

/**
 * The snippet of what an application served below a folder declares, shown by the page tools/ssr/deployment.
 */
export const BASE_FOLDER: SourceFile = {
  name: 'src/entry-server.ts',
  lang: 'ts',
  code: `// vite.config.ts:  base: '/shop/'
// src/index.html:  <base href="/shop/">, first in the <head>

export function render(url: string, request?: Request): Promise<RenderedPage> {
  return (request ? renderToStream : renderPage)(MyAppRootComponent, undefined, {
    url,
    // The path of the <base href>
    base: '/shop/',
    request,
    signal: AbortSignal.timeout(RENDER_TIMEOUT)
  });
}`
};

/**
 * The snippet of a `server.ts` sending early hints, shown by the page tools/ssr/deployment and the API reference of
 * common.
 */
export const EARLY_HINTS: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { getEarlyHints } from '@xaendar/common';
import { readFile } from 'node:fs/promises';

// Once, as the server starts: every page loads them
const hints = getEarlyHints(await readFile(resolve(import.meta.dirname, 'dist/server/index.html'), 'utf-8'));

const server = createServer((request, response) => {
  // Only for a page a browser opens, before rendering it
  if (hints.length && request.headers['sec-fetch-mode'] === 'navigate') {
    response.writeEarlyHints({ link: hints });
  }

  return handler(request, response);
}).setTimeout(60_000);`
};

/**
 * The snippet `vite.config.ts` of a project rendering on the server without the CLI, shown by the page
 * tools/ssr/deployment and the API reference of build-tools.
 */
export const SSR_VITE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import babel from '@rolldown/plugin-babel';
import { xaendarPlugin } from '@xaendar/build-tools';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  envDir: '..',
  plugins: [
    babel({
      presets: [{
        preset: () => ({ plugins: [['@babel/plugin-proposal-decorators', { version: '2023-11' }]] }),
        rolldown: { filter: { code: '@' } }
      }]
    }),
    // The entry is relative to the root of Vite: src/entry-server.ts
    xaendarPlugin({ ssr: { entry: 'entry-server.ts' } })
  ],
  build: {
    outDir: '../dist/client',
    emptyOutDir: true
  }
});

// The build of the server, run after the one of the browser:
//   vite build --ssr src/entry-server.ts --outDir dist/server`
};
