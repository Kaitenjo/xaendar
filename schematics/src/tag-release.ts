import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PackageJson } from 'type-fest';

/**
 * Path of the root `package.json`, whose version names the tag. This script runs from the `schematics` directory.
 */
const ROOT_PACKAGE_JSON = '../package.json';

/**
 * Reads the version of the root `package.json`.
 *
 * @returns The version of the release, e.g. `'1.3.2'`.
 *
 * @throws Will throw if the `package.json` cannot be read or has no `version`.
 */
function readVersion(): string {
  const packageJson: PackageJson = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, { encoding: 'utf-8' }));

  if (!packageJson.version) {
    throw new Error(`${ROOT_PACKAGE_JSON} has no version`);
  }

  return packageJson.version;
}

/**
 * Tells whether a tag already exists in the local repository.
 *
 * @param tag - The name of the tag.
 *
 * @returns `true` if the tag exists.
 */
function tagExists(tag: string): boolean {
  return execFileSync('git', ['tag', '--list', tag], { encoding: 'utf-8' }).trim() === tag;
}

/**
 * Tells whether a tag exists on `origin`.
 *
 * @param tag - The name of the tag.
 *
 * @returns `true` if `origin` holds the tag.
 *
 * @throws Will throw if `origin` cannot be reached.
 */
function remoteTagExists(tag: string): boolean {
  return !!execFileSync('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], { encoding: 'utf-8' }).trim();
}

/**
 * Reads the commit a revision names.
 *
 * @param revision - The revision, e.g. `HEAD`.
 *
 * @returns The hash of the commit.
 *
 * @throws Will throw if the revision names no commit.
 */
function readCommit(revision: string): string {
  return execFileSync('git', ['rev-parse', '--verify', revision], { encoding: 'utf-8' }).trim();
}

/**
 * Creates the tag `xaendar--v<version>` on the current commit and pushes it to `origin`.
 *
 * The version is the one of the root `package.json`. A tag that already exists, as in a release run again without a
 * bump (`--bump=none`), is not created again but still pushed: the run that stopped may have failed to push it, and
 * pushing a tag `origin` already holds does nothing (one naming another commit fails). A tag only `origin` holds, pushed
 * by the run that stopped from another clone, is fetched instead of created: a tag made again here would not be the
 * same, and `origin` would refuse it. A tag already made, here or on `origin`, must name `HEAD`, the commit of the
 * release, as `check-release` checks with `--bump=none` but not with a bump: one naming another commit, left by another
 * release of the version, stops the release before the tag is pushed and anything is published. Exits the process with
 * code `1` if the creation, the fetch or the push fails.
 *
 * @example
 * tagRelease(); // creates and pushes xaendar--v1.3.2
 */
function tagRelease(): void {
  const version = readVersion();
  const tag = `xaendar--v${version}`;

  try {
    // A release run again without a bump (--bump=none) finds its tag already made, pushed or not, here or in another clone
    if (tagExists(tag)) {
      console.log(`📤 The tag ${tag} already exists: pushing it...`);
    } else if (remoteTagExists(tag)) {
      console.log(`📥 The tag ${tag} is already on origin: fetching it...`);
      execFileSync('git', ['fetch', '--no-tags', 'origin', `refs/tags/${tag}:refs/tags/${tag}`], { stdio: 'inherit' });
    } else {
      console.log(`🏷️  Creating and pushing the tag ${tag}...`);
      execFileSync('git', ['tag', tag], { stdio: 'inherit' });
    }

    // A tag made by another run names the commit of the release only when that run stopped on it: check-release
    // checked it with --bump=none, not with a bump, where it comes from another release of this version
    const commit = readCommit(`refs/tags/${tag}^{commit}`);
    const head = readCommit('HEAD');
    if (commit !== head) {
      console.error(`❌ ${tag} names ${commit}, not HEAD ${head}: another release of ${version} made it, and it would not name the commit of the packages published. Release a new version`);
      process.exit(1);
    }

    execFileSync('git', ['push', 'origin', tag], { stdio: 'inherit' });
    console.log(`✅ Tag ${tag} pushed successfully`);
  } catch (err) {
    const error = err as Error;
    console.error(`❌ Failed to create, fetch or push the tag ${tag}:`, error.message);
    process.exit(1);
  }
}

tagRelease();
