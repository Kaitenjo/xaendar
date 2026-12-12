import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PackageJson } from 'type-fest';

/**
 * Path of the root `package.json`, whose version names the release. This script runs from the `schematics` directory.
 */
const ROOT_PACKAGE_JSON = '../package.json';

/**
 * The branch releases are made from: `commit-release` pushes the branch checked out.
 */
const RELEASE_BRANCH = 'main';

/**
 * The files a release changes before its commit, paths from the root of the repository: the versions `update-version`
 * writes (root, packages, plugin, catalog) and the lockfile the install updates.
 */
const RELEASE_FILES = [
  /^package\.json$/,
  /^package-lock\.json$/,
  /^packages\/[^/]+\/package\.json$/,
  /^plugins\/xaendar\/\.claude-plugin\/plugin\.json$/,
  /^\.claude-plugin\/marketplace\.json$/
];

/**
 * Runs git and returns what it prints, trimmed.
 *
 * @param args - The arguments of git.
 * @returns The output.
 * @throws If git exits with an error.
 */
function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Stops the release, before anything changes.
 *
 * @param message - Why the release stops.
 */
function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

/**
 * Reads the value of `--bump=<value>`, the only argument `deploy` passes.
 *
 * @returns The value of `--bump`.
 */
function readBump(): string {
  const arg = process.argv.find(argument => argument.startsWith('--bump='));
  return arg ? arg.slice('--bump='.length) : fail('check-release is run by deploy, with --bump=<value>');
}

/**
 * Reads the version of the root `package.json`.
 *
 * @returns The version of the release, e.g. `'1.3.7'`.
 */
function readVersion(): string {
  const packageJson: PackageJson = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, { encoding: 'utf-8' }));
  return packageJson.version ?? fail(`${ROOT_PACKAGE_JSON} has no version`);
}

/**
 * Reads the branch checked out.
 *
 * @returns Its name, or `undefined` for a detached `HEAD`.
 */
function readBranch(): string | undefined {
  try {
    return git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    return undefined;
  }
}

/**
 * Lists the tracked files changed since `HEAD`, staged or not, and the new files git does not ignore, paths from the
 * root of the repository: the first ones `commit-release` would commit (`git commit --all`), the others it would leave
 * out while the build reads them (the extension copies its folders and the files of the root).
 *
 * @returns The paths of the files.
 */
function readChangedFiles(): string[] {
  const tracked = git('diff', '--name-only', 'HEAD').split('\n');
  // From the root of the repository (:/), whereas this script runs from the schematics directory
  const untracked = git('ls-files', '--others', '--exclude-standard', '--full-name', ':/').split('\n');
  return tracked.concat(untracked).filter(Boolean);
}

/**
 * Reads the commit a tag names, in the local repository or else on `origin`: a release stopped after pushing its tag
 * may be finished from another clone, which has not fetched it.
 *
 * @param tag - The name of the tag.
 * @returns The hash of the commit, or `undefined` when the tag exists in neither.
 */
function readTagCommit(tag: string): string | undefined {
  try {
    return git('rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`);
  } catch {
    // An annotated tag is listed twice, the second time with the commit it names (^{})
    const refs = git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`).split('\n').filter(Boolean).map(line => line.split('\t'));
    return (refs.find(([, ref]) => ref.endsWith('^{}')) ?? refs[0])?.[0];
  }
}

/**
 * Checks, before anything changes, that a release can start: from `main`, since `commit-release` pushes the branch
 * checked out, and from a clean working tree, since it commits every tracked file changed (`git commit --all`) but no
 * new file, and the packages are built from the working tree: a new file git does not ignore counts as a change.
 *
 * With `--bump=none`, which finishes a release stopped halfway, the release must be finished from its own commit: the
 * one its tag `xaendar--v<version>` names when the tag exists (locally or on `origin`), else the commit
 * `Release <version>` at `HEAD`, both with a clean working tree; or, when the release stopped before its commit, a
 * working tree changing only the files of the release (see {@link RELEASE_FILES}). Otherwise the remaining packages of
 * the version would be built from later commits than the ones already published and tagged: a new version is released
 * instead.
 *
 * Exits the process with code `1` when the release cannot start.
 */
function checkRelease(): void {
  const bump = readBump();
  const branch = readBranch();
  if (branch !== RELEASE_BRANCH) {
    fail(`A release is made from ${RELEASE_BRANCH}, which commit-release pushes: ${branch ? `the branch is ${branch}` : 'HEAD is detached'}`);
  }

  const changed = readChangedFiles();
  if (bump !== 'none') {
    if (changed.length) {
      fail(`A release starts from a clean working tree, since its commit holds every tracked file changed but no new file, and the build reads them all: commit, stash or remove ${changed.join(', ')}`);
    }

    console.log(`✅ The release starts from ${RELEASE_BRANCH}, with a clean working tree`);
    return;
  }

  const version = readVersion();
  const tag = `xaendar--v${version}`;
  const head = git('rev-parse', 'HEAD');
  const tagCommit = readTagCommit(tag);
  const committed = tagCommit !== undefined || git('log', '-1', '--format=%s') === `Release ${version}`;
  if (tagCommit !== undefined && tagCommit !== head) {
    fail(`${tag} names ${tagCommit}, not HEAD ${head}: ${RELEASE_BRANCH} moved on since the release of ${version} stopped, and its remaining packages would be built from later commits. Release a new version`);
  }

  if (committed && changed.length) {
    fail(`The release ${version} is committed at HEAD: commit, stash or remove ${changed.join(', ')}, which would go out with it uncommitted`);
  }

  if (!committed) {
    const others = changed.filter(file => !RELEASE_FILES.some(pattern => pattern.test(file)));
    if (!changed.length || others.length) {
      fail(`HEAD is not the commit "Release ${version}" and ${changed.length ? `the working tree changes files no release changes (${others.join(', ')})` : 'the working tree holds no release stopped before its commit'}: finish the release from its commit, or release a new version`);
    }
  }

  console.log(`✅ The release ${version} is finished from its commit${committed ? '' : ', still to be made'}`);
}

checkRelease();
