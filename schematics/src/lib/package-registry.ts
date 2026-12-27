import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename } from 'node:path';
import type { PackedPackage } from './packed-packages.ts';

/**
 * The registry the packages of the others come from.
 */
const NPM_REGISTRY = 'https://registry.npmjs.org';

/**
 * The time every package is published at, for the package managers refusing a version too young.
 */
const PUBLISHED_AT = '2020-01-01T00:00:00.000Z';

/**
 * Starts a registry of npm on this computer, serving the packages packed as npm will once they are published and
 * sending who asks for any other one to npm.
 *
 * @param packages - The packages packed.
 * @returns The server, to close at the end, and the address of the registry.
 */
export async function startRegistry(packages: readonly PackedPackage[]): Promise<{ server: Server, url: string }> {
  const tarballs = new Map(packages.map(({ file }) => [`/-/${basename(file)}`, readFileSync(file)]));
  const server = createServer((request, response) => {
    const path = decodeURIComponent(request.url!);
    const tarball = tarballs.get(path);
    const found = packages.find(({ packageJson }) => path === `/${packageJson.name}`);
    if (tarball) {
      response.writeHead(200, { 'content-type': 'application/octet-stream' }).end(tarball);
    } else if (found) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(describe(found, url, tarballs)));
    } else {
      response.writeHead(302, { location: `${NPM_REGISTRY}${request.url}` }).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { server, url };
}

/**
 * Describes a package as npm does to who installs it: the version packed is its only one, and the latest.
 *
 * @param packed - The package.
 * @param url - The address of the registry.
 * @param tarballs - The tarballs, by their path in the registry.
 * @returns The document of the package.
 */
function describe({ file, packageJson }: PackedPackage, url: string, tarballs: ReadonlyMap<string, Buffer>): object {
  const { name, version } = packageJson;
  const path = `/-/${basename(file)}`;
  const integrity = `sha512-${createHash('sha512').update(tarballs.get(path)!).digest('base64')}`;
  return {
    _id: name,
    name,
    'dist-tags': { latest: version },
    versions: { [version]: { ...packageJson, _id: `${name}@${version}`, dist: { tarball: `${url}${path}`, integrity } } },
    time: { created: PUBLISHED_AT, modified: PUBLISHED_AT, [version]: PUBLISHED_AT }
  };
}
