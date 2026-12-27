import { gzipSync } from 'node:zlib';

/**
 * Creates the tarball `npm pack` makes of a package, with the fields of the headers the release reads.
 *
 * @param packageJson - The `package.json` of the package.
 * @param files - The other files, put before it, their content by their path from the folder of the package.
 * @returns The tarball.
 */
export function createTarball(packageJson: object, files: Record<string, string> = {}): Buffer {
  const blocks = Object.entries({ ...files, 'package.json': JSON.stringify(packageJson) }).flatMap(([path, content]) => {
    const header = Buffer.alloc(512);
    const data = Buffer.from(content);
    header.write(`package/${path}`, 0);
    header.write(data.length.toString(8).padStart(11, '0'), 124);
    return [header, data, Buffer.alloc(-data.length & 511)];
  });
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
