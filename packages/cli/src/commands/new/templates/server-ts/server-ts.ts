/**
 * Generates the content of the server of the application in production, `server.ts`, run by `npm run serve` once the
 * project is built: `node:http` with the handler of `@xaendar/common/node`, which holds the rules of the pages, of the files and of
 * the languages of a project with `i18n`, so that a project gets their fixes by updating its packages. The file belongs to the
 * project, which answers paths of its own before the handler, or adds headers to its responses.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function serverTs(componentName: string): string {
  return `import { createRequestHandler, startServer } from '@xaendar/common/node';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

/**
 * Answers a request with a file of the build, a page \`xd prerender\` wrote, or a page rendered by \`src/entry-server.ts\`.
 */
const handler = await createRequestHandler({
  // What xd build wrote
  dist: resolve(import.meta.dirname, 'dist'),
  // The page the browser renders when the server fails to render it
  fallback: '<${componentName}></${componentName}>'
});

// Closes a connection nothing crosses for a minute, or two while a page is left to send: a visitor never reading it would have the server hold it for good
const server = createServer(handler).setTimeout(60_000);

startServer(server, Number(process.env.PORT ?? 3000));
`;
}
