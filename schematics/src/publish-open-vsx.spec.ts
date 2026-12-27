import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';

/**
 * A request the registry received.
 */
type RegistryRequest = {
  /**
   * The method and the address, separated by a space.
   */
  request: string;

  /**
   * The headers.
   */
  headers: IncomingHttpHeaders;

  /**
   * The body, as a text.
   */
  body: string;
};

/**
 * The registry of the test running, closed after it.
 */
let registry: Server | undefined;

afterEach(() => {
  registry?.close();
  registry = undefined;
  removeRepositories();
});

/**
 * Publishes an extension on a registry of this computer.
 *
 * @param status - The status the registry answers with, `0` to close the connection instead.
 * @param answer - The body it answers with.
 * @param token - The value of `OVSX_PAT`.
 * @param files - The files `pack-projects` left.
 * @returns What the script printed, and the requests the registry received.
 */
async function publish(status: number, answer: string, token = 'the token', files: Record<string, string> = { 'output/extension.vsix': 'packed' }): Promise<ScriptResult & { requests: RegistryRequest[] }> {
  const requests: RegistryRequest[] = [];
  registry = createServer(async (request, response) => {
    requests.push({ request: `${request.method} ${request.url}`, headers: request.headers, body: (await buffer(request)).toString() });
    if (status) {
      response.writeHead(status).end(answer);
    } else {
      request.socket.destroy();
    }
  }).listen(0, '127.0.0.1');
  await once(registry, 'listening');

  // Not `run` of the repository, which waits for the script without letting this registry answer
  const { root } = createRepository(files);
  const env = { ...process.env, OVSX_PAT: token, OVSX_REGISTRY_URL: `http://127.0.0.1:${(registry.address() as AddressInfo).port}` };
  return new Promise(done => {
    const script = execFile(process.execPath, [resolve(import.meta.dirname, 'publish-open-vsx.ts')], { cwd: join(root, 'schematics'), env }, (_, stdout, stderr) => {
      done({ status: script.exitCode, output: stdout + stderr, requests });
    });
  });
}

describe('publish-open-vsx', () => {
  it('gives the registry the extension packed, with the token', async () => {
    const { status, output, requests } = await publish(201, '{ "namespace": "xaendar", "name": "language-service", "version": "1.6.0" }');

    expect(output).toContain('✅ VS Code extension 1.6.0 published on Open VSX\n');
    expect(status).toBe(0);
    expect(requests).toEqual([{
      request: 'POST /api/-/publish?token=the+token',
      headers: expect.objectContaining({ 'authorization': 'Bearer the token', 'content-type': 'application/octet-stream' }),
      body: 'packed'
    }]);
  });

  it('publishes nothing without a token, and lets the release go on', async () => {
    const { status, output, requests } = await publish(201, '{}', '');

    expect({ status, output }).toEqual({ status: 0, output: '⚠️ OVSX_PAT is not set: the VS Code extension is not published on Open VSX\n' });
    expect(requests).toEqual([]);
  });

  it('skips a version already published', async () => {
    const { status, output } = await publish(400, '{ "error": "Extension xaendar.language-service 1.6.0 is already published." }');

    expect(output).toContain('✅ Extension xaendar.language-service 1.6.0 is already published.\n');
    expect(status).toBe(0);
  });

  it.each([
    ['refuses it', 400, '{ "error": "Unknown publisher: xaendar" }', 'Unknown publisher: xaendar\n'],
    ['answers no reason', 401, '{}', '401 Unauthorized\n'],
    ['answers with a page', 503, '<html></html>', '503 Service Unavailable\n'],
    ['closes the connection', 0, '', 'other side closed\n']
  ])('fails when the registry %s, never writing the token', async (_, code, answer, message) => {
    const { status, output } = await publish(code, answer);

    expect(output).toContain(`❌ Failed to publish the VS Code extension on Open VSX: ${message}`);
    expect(output).not.toContain('the token');
    expect(status).toBe(1);
  });

  it('fails when the extension is not packed', async () => {
    const { status, output, requests } = await publish(201, '{}', 'the token', {});

    expect(output).toContain('❌ Extension not packed.');
    expect(status).toBe(1);
    expect(requests).toEqual([]);
  });
});
