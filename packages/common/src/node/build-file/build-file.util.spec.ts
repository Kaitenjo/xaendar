import { once } from 'node:events';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, request as sendRequest, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type BuildFile, sendBuildFile } from './build-file.util';

/**
 * The folder of the file sent, removed after each spec.
 */
let folder: string;

/**
 * The server of a spec.
 */
let server: Server;

/**
 * Asks a server for a file of four bytes.
 *
 * @param before - Runs before it is sent.
 * @returns The file, and a promise resolving to the bytes received, rejecting when the connection closes before they all came.
 */
async function send(before?: (request: IncomingMessage, response: ServerResponse) => Promise<unknown>): Promise<{ file: BuildFile, sent: Promise<void>, received: Promise<number> }> {
  const path = join(folder, 'video.mp4');
  await writeFile(path, 'text');
  const file = { handle: await open(path), size: 4, modified: 0 };
  const { promise: sent, resolve, reject } = Promise.withResolvers<void>();
  server = createServer((request, response) => {
    Promise.resolve(before?.(request, response)).then(() => sendBuildFile(request, response, file, 'video/mp4')).then(resolve, reject);
  });
  await new Promise<void>(listening => server.listen(0, listening));
  const received = new Promise<number>((end, fail) => {
    let bytes = 0;
    sendRequest({ port: (server.address() as AddressInfo).port }, response => {
      response.on('data', (chunk: Buffer) => bytes += chunk.length).on('error', fail).on('end', () => end(bytes));
    }).on('error', fail).end();
  });
  return { file, sent, received };
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'xaendar-file-'));
});

afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await rm(folder, { recursive: true });
});

describe('sendBuildFile()', () => {
  it('closes the file once sent', async () => {
    const { file, sent, received } = await send();

    expect(await received).toBe(4);
    await sent;
    await expect.poll(() => file.handle.fd).toBe(-1);
  });

  it('closes the file for a visitor who left before it was sent', async () => {
    const { file, sent, received } = await send((request, response) => {
      request.socket.destroy();
      return once(response, 'close');
    });

    await expect(received).rejects.toThrow();
    await sent;
    await expect.poll(() => file.handle.fd).toBe(-1);
  });
});
