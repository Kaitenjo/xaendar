import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { PackageJson } from 'type-fest';

/**
 * The folder `pack-projects` writes what a release publishes into. The scripts run from the `schematics` directory.
 */
export const OUTPUT_DIR = '../output';

/**
 * The VS Code extension packed, in {@link OUTPUT_DIR}.
 */
export const EXTENSION_FILE = `${OUTPUT_DIR}/extension.vsix`;

/**
 * The size of a block of a tar archive, which its headers and its files take whole numbers of.
 */
const TAR_BLOCK = 512;

/**
 * A package packed by `npm pack`.
 */
export type PackedPackage = {
  /**
   * The path of its tarball.
   */
  file: string;

  /**
   * The `package.json` in the tarball, the one npm gives who installs the package.
   */
  packageJson: PackageJson & { name: string, version: string };
};

/**
 * Reads the `package.json` of a package out of its tarball: the header of each file of a tar archive holds its path at
 * the byte 0 and its size, in octal, at the byte 124.
 *
 * @param file - The path of the tarball.
 * @returns The `package.json`.
 * @throws If the tarball holds none.
 */
function readPackageJson(file: string): PackedPackage['packageJson'] {
  const archive = gunzipSync(readFileSync(file));
  for (let start = 0; start < archive.length;) {
    const path = archive.toString('utf-8', start, start + 100).replace(/\0.*$/s, '');
    const size = parseInt(archive.toString('utf-8', start + 124, start + 136), 8) || 0;
    const content = start + TAR_BLOCK;
    if (path === 'package/package.json') {
      return JSON.parse(archive.toString('utf-8', content, content + size)) as PackedPackage['packageJson'];
    }

    start = content + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }

  throw new Error(`${file} holds no package.json`);
}

/**
 * Reads the packages `pack-projects` left to publish.
 *
 * @returns The packages, in the order of their files: none when nothing is packed.
 */
export function readPackedPackages(): PackedPackage[] {
  if (!existsSync(OUTPUT_DIR)) {
    return [];
  }

  return readdirSync(OUTPUT_DIR)
    .filter(name => name.endsWith('.tgz'))
    .map(name => join(OUTPUT_DIR, name))
    .map(file => ({ file, packageJson: readPackageJson(file) }));
}
