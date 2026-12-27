import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTarball } from '../testing/tarball.ts';
import { startRegistry } from './package-registry.ts';

/**
 * The part of the document of a package the tests read.
 */
type PackageDocument = {
  'dist-tags': { latest: string };
  versions: Record<string, { dependencies: Record<string, string>, dist: { tarball: string, integrity: string } }>;
};

describe('startRegistry', () => {
  const packageJson = { name: '@xaendar/core', version: '1.6.0', dependencies: { '@xaendar/common': '1.6.0' } };
  const tarball = createTarball(packageJson);
  let folder: string;
  let registry: { server: Server, url: string };

  beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), 'xaendar-registry-'));
    const file = join(folder, 'xaendar-core-1.6.0.tgz');
    writeFileSync(file, tarball);
    registry = await startRegistry([{ file, packageJson }]);
  });

  afterEach(() => {
    registry.server.close();
    registry.server.closeAllConnections();
    rmSync(folder, { recursive: true, force: true });
  });

  it('serves the packages packed as the latest version, with their tarball', async () => {
    // npm escapes the slash of a scope
    const document = await (await fetch(`${registry.url}/@xaendar%2fcore`)).json() as PackageDocument;
    expect(document['dist-tags'].latest).toBe('1.6.0');
    const { dependencies, dist } = document.versions['1.6.0'];
    expect(dependencies).toEqual(packageJson.dependencies);

    const served = Buffer.from(await (await fetch(dist.tarball)).arrayBuffer());
    expect(served.equals(tarball)).toBe(true);
    expect(dist.integrity).toBe(`sha512-${createHash('sha512').update(served).digest('base64')}`);
  });

  it('sends to npm for any other package', async () => {
    const { status, headers } = await fetch(`${registry.url}/@types%2fnode`, { redirect: 'manual' });
    expect(status).toBe(302);
    expect(headers.get('location')).toBe('https://registry.npmjs.org/@types%2fnode');
  });
});
