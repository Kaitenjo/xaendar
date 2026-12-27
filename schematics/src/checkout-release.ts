import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PackageJson } from 'type-fest';

/**
 * Path of the root `package.json`, whose version names the release. This script runs from the `schematics` directory.
 */
const ROOT_PACKAGE_JSON = '../package.json';

/**
 * Runs git and returns what it prints, trimmed.
 *
 * @param args - The arguments of git.
 * @returns The output.
 * @throws If git exits with an error.
 */
function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf-8' }).trim();
}

/**
 * Finds the commit of a release: the one its tag names or, when the release stopped before its tag, the one
 * `commit-release` made.
 *
 * @param version - The version of the release.
 * @returns The hash of the commit, or an empty text when there is none.
 */
function findReleaseCommit(version: string): string {
  try {
    return git('rev-parse', '--verify', '--quiet', `refs/tags/xaendar--v${version}^{commit}`);
  } catch {
    return git('log', '-1', '--format=%H', '--extended-regexp', `--grep=^Release ${version.replaceAll('.', '\\.')}$`);
  }
}

/**
 * Moves `main` back to the commit of the release whose version the root `package.json` holds: one stopped halfway is
 * finished with the sources of the packages it already published, whatever reached `main` since.
 *
 * `release.yml` runs it with `none` in the clone of each job, which must hold the tags and the history of `main`,
 * before the install: it needs Node alone. Without a commit of the release `main` stays where it is, and
 * `check-release` tells why there is nothing to finish.
 */
function checkoutRelease(): void {
  const { version } = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, { encoding: 'utf-8' })) as PackageJson;
  const commit = findReleaseCommit(version!);
  if (!commit) {
    console.log(`⏭️  No commit of a release ${version}: main stays where it is`);
    return;
  }

  git('switch', '--quiet', '--force-create', 'main', commit);
  console.log(`✅ main is at the commit of the release ${version}, ${commit}`);
}

checkoutRelease();
