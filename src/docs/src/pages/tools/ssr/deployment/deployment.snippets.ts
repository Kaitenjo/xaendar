import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet of a `server.ts` sending early hints, shown by the page tools/ssr/deployment and the API reference of
 * common.
 */
export const EARLY_HINTS: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { getEarlyHints } from '@xaendar/common';

// Once, as the server starts: every page loads them
const hints = getEarlyHints(template);

const server = createServer(async (request, response) => {
  // Only for a page a browser opens, before rendering it
  if (hints.length && request.headers['sec-fetch-mode'] === 'navigate') {
    response.writeEarlyHints({ link: hints });
  }

  // …
});`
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
