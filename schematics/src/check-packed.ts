import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { EXTENSION_FILE, readPackedPackages } from './lib/packed-packages.ts';
import { readPublishedPackages } from './lib/published-projects.ts';

/**
 * Checks, before the release makes its commit, that `output` holds the packages of the repository at the version of the
 * release, all of them and no other, and the VS Code extension. The job `pack` of `release.yml` left them, where the
 * packages the lockfile installs run: `publish` gives the names of the files and of the packages to a shell holding the
 * credentials, so each must be the one `npm pack` gives.
 *
 * Exits the process with code `1` when they are not.
 */
function checkPacked(): void {
  // As npm names a tarball: xaendar-core-1.6.0.tgz for @xaendar/core, create-xaendar-1.6.0.tgz for create-xaendar
  const expected = readPublishedPackages().map(({ name, version }) => `${name!.replace('@', '').replace('/', '-')}-${version}.tgz (${name}@${version})`);
  const packed = readPackedPackages().map(({ file, packageJson: { name, version } }) => `${basename(file)} (${name}@${version})`);
  const missing = expected.filter(name => !packed.includes(name)).concat(existsSync(EXTENSION_FILE) ? [] : basename(EXTENSION_FILE));
  const others = packed.filter(name => !expected.includes(name));
  if (missing.length || others.length) {
    console.error(`❌ The packages packed are not the ones of the release${missing.length ? `\n   Missing: ${missing.join(', ')}` : ''}${others.length ? `\n   Not of the release: ${others.join(', ')}` : ''}`);
    process.exit(1);
  }

  console.log(`✅ ${packed.length} packages packed, the ones of the release`);
}

checkPacked();
