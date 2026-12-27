import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { PackageJson } from 'type-fest';

/**
 * Path of the root `package.json`, whose version names the release. This script runs from the `schematics` directory.
 */
const ROOT_PACKAGE_JSON = '../package.json';

/**
 * Reads the version of the root `package.json`.
 *
 * @returns The version of the release, e.g. `'1.3.7'`.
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
 * Tells whether the branch checked out holds `HEAD` on `origin` too, which may be further ahead.
 *
 * @returns `true` when `origin` has the commit.
 *
 * @throws Will throw if `origin` cannot be reached.
 */
function isOnOrigin(): boolean {
  const branch = execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], { encoding: 'utf-8' }).trim();
  execFileSync('git', ['fetch', '--quiet', 'origin', branch], { stdio: 'inherit' });
  return spawnSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'FETCH_HEAD']).status === 0;
}

/**
 * Commits the changes of the release, `Release <version>`, and pushes the commit to the branch it was made on.
 *
 * The commit holds the tracked files the release changed: the versions written by `update-version` (packages, plugin,
 * catalog), the changelog `release-changelog` writes and the fragments it removes, the lockfile the install updates
 * with the new version, and the fixes of `check-dependencies`; new files, such as the tarballs of `pack-projects`, stay
 * out. It runs before `tag-release`, so the tag names the commit holding the version it names, and both before the
 * publication, so a version on npm always has its commit and its tag. The identity of the commit is the one git is
 * configured with: the release workflow sets the owner's (see the Commits section of `CLAUDE.md`).
 *
 * When nothing changed, as in a release run again without a bump (`--bump=none`), it commits nothing but still pushes
 * the branch: the commit of the release made by the run that stopped may never have reached `origin` (a push that
 * failed), and a version is published only once its commit is there. Unless `origin` has it: other commits may have
 * reached the branch since, and the push would be rejected. Exits the process with code `1` if the commit or the push
 * fails.
 *
 * @example
 * commitRelease(); // commits and pushes "Release 1.3.7"
 */
function commitRelease(): void {
  const message = `Release ${readVersion()}`;

  // A release run again without a bump (--bump=none) finds its commit already made, pushed or not
  const changed = !!execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf-8' }).trim();

  try {
    if (changed) {
      console.log(`📝 Committing and pushing "${message}"...`);
      execFileSync('git', ['commit', '--all', '--message', message], { stdio: 'inherit' });
    } else if (isOnOrigin()) {
      console.log(`⏭️  ${message} is already on origin`);
      return;
    } else {
      console.log(`📤 Nothing to commit for ${message}: pushing the branch...`);
    }

    execFileSync('git', ['push', 'origin', 'HEAD'], { stdio: 'inherit' });
    console.log(`✅ ${message} pushed successfully`);
  } catch (err) {
    const error = err as Error;
    console.error(`❌ Failed to commit or push ${message}:`, error.message);
    process.exit(1);
  }
}

commitRelease();
