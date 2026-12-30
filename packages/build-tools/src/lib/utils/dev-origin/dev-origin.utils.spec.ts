import { EventEmitter } from 'node:events';
import { type IncomingMessage, request, type ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { createDevOrigin } from './dev-origin.utils';

/**
 * Creates a dev server whose middlewares answer the path, the host and the scheme they read.
 *
 * @param https - The options of TLS of its configuration, none by default.
 * @returns The server.
 */
function createDevServer(https?: object) {
  const middlewares = vi.fn((incoming: IncomingMessage, response: ServerResponse) => {
    response.end([incoming.url, incoming.headers.host, incoming.headers['x-forwarded-proto']].join(' '));
  });
  return { httpServer: new EventEmitter(), config: { server: { https } }, middlewares, resolvedUrls: { local: ['https://localhost:4200/shop/'], network: [] } };
}

/**
 * Sends a request with its headers written as they are, `Host` included.
 *
 * @param origin - The origin.
 * @param headers - The headers.
 * @returns The status of the answer.
 */
function statusOf(origin: string, headers: Record<string, string>): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    request(origin, { headers }, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject).end();
  });
}

describe('createDevOrigin()', () => {
  it.each([
    ['the origin of its local address', { local: ['http://localhost:4200/shop/'], network: ['http://192.168.1.2:4200/shop/'] }, 'http://localhost:4200'],
    ['the origin of its address on the network, listening on that one alone', { local: [], network: ['http://192.168.1.2:4200/'] }, 'http://192.168.1.2:4200'],
    ['nothing when Vite knows no address', null, undefined]
  ])('gives %s', async (_title, resolvedUrls, origin) => {
    expect(await createDevOrigin({ ...createDevServer(), resolvedUrls } as unknown as ViteDevServer)()).toBe(origin);
  });

  it('gives no origin over HTTPS when another server handles the requests', async () => {
    expect(await createDevOrigin({ ...createDevServer({}), httpServer: null, resolvedUrls: null } as unknown as ViteDevServer)()).toBeUndefined();
  });

  it('answers the pages without TLS over HTTPS, on one port of this machine, as a proxy ending TLS until the dev server closes', async () => {
    const server = createDevServer({ cert: 'self-signed' });
    const devOrigin = createDevOrigin(server as unknown as ViteDevServer);

    const origin = (await devOrigin())!;

    expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(await devOrigin()).toBe(origin);
    expect(await (await fetch(`${origin}/api/user?id=1`, { headers: { 'x-xaendar-page': '1' } })).text()).toBe('/api/user?id=1 localhost:4200 https');

    server.httpServer.emit('close');
    await expect(fetch(origin)).rejects.toThrow();
  });

  it('refuses there what no page of the server sent, and the host of a site led to this machine', async () => {
    const server = createDevServer({ cert: 'self-signed' });
    const origin = (await createDevOrigin(server as unknown as ViteDevServer)())!;

    expect(await statusOf(origin, {})).toBe(403);
    expect(await statusOf(origin, { 'x-xaendar-page': '1', host: `attacker.example:${new URL(origin).port}` })).toBe(403);
    expect(server.middlewares).not.toHaveBeenCalled();
    server.httpServer.emit('close');
  });
});
