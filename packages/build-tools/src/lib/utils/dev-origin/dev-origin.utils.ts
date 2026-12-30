import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { HttpServer, ViteDevServer } from 'vite';
import { PAGE_REQUEST } from '../../costants/page-request';

/**
 * Creates the function giving the origin the pages rendered on the server send the requests to their site to: the one
 * the dev server listens on or, over HTTPS, a port of this machine answering as it does (see {@link listenForPages}).
 *
 * @param server - The dev server.
 * @returns The function, giving `undefined` when another server handles the requests (`middlewareMode`).
 */
export function createDevOrigin(server: ViteDevServer): () => Promise<string | undefined> {
  const { httpServer, config } = server;
  if (!httpServer || !config.server.https) {
    return async () => originOf(server);
  }

  let origin: Promise<string> | undefined;
  return () => origin ??= listenForPages(server, httpServer);
}

/**
 * Answers the requests of the pages on a port of this machine alone, without TLS, by the middlewares of the dev server.
 * Node would refuse its certificate in development: self-signed, signed by an authority Node does not know, or made for
 * other names than the address it is asked at. The middlewares read the host of the dev server, and the scheme from
 * `X-Forwarded-Proto`, as behind a proxy ending TLS.
 *
 * N.B. Deliberate: any other request is refused. Over HTTPS Vite does not check the `Host` header, since a site leading
 * its name to this machine (DNS rebinding) has no certificate the server shows: here it could read the sources.
 *
 * @param server - The dev server.
 * @param httpServer - What it listens with, whose end closes the port.
 * @returns The origin of the port.
 * @throws When no port can be listened on.
 */
async function listenForPages(server: ViteDevServer, httpServer: HttpServer): Promise<string> {
  const pages = createServer((request, response) => {
    const { headers } = request;
    if (headers.host !== `127.0.0.1:${request.socket.localPort}` || headers[PAGE_REQUEST] === undefined) {
      response.writeHead(403).end();
      return;
    }

    headers.host = new URL(originOf(server)!).host;
    headers['x-forwarded-proto'] = 'https';
    server.middlewares(request, response);
  });
  httpServer.on('close', () => {
    pages.close();
    pages.closeAllConnections();
  });
  pages.listen(0, '127.0.0.1').unref();
  await once(pages, 'listening');
  return `http://127.0.0.1:${(pages.address() as AddressInfo).port}`;
}

/**
 * Gives the origin the dev server listens on, which it reaches itself by.
 *
 * @param server - The dev server.
 * @returns The origin, `undefined` when another server handles its requests (`middlewareMode`).
 */
function originOf({ resolvedUrls }: ViteDevServer): string | undefined {
  // A server given an address of the network alone has no local one
  const url = resolvedUrls?.local[0] ?? resolvedUrls?.network[0];
  return url && new URL(url).origin;
}
