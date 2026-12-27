import { createRequestHandler, startServer } from '@xaendar/common/node';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

/**
 * Answers a request with a file of the build, the pages of the demos included, a page `xd prerender` wrote, or a page rendered by
 * `src/entry-server.ts`.
 */
const handler = await createRequestHandler({
  // What xd build wrote
  dist: resolve(import.meta.dirname, 'dist'),
  // The page the browser renders when the server fails to render it
  fallback: '<docs-app></docs-app>'
});

// Closes a connection nothing crosses for a minute, or two while a page is left to send: a visitor never reading it would have the server hold it for good
const server = createServer(handler).setTimeout(60_000);

startServer(server, Number(process.env.PORT ?? 3000));
