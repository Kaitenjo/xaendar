import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DeployStep } from './types/deploy-step.type.js';

/**
 * Directory of the compiled schematics (`schematics/dist`), the one of this script.
 */
const SCHEMATICS_DIST = import.meta.dirname;

/**
 * Directory of the `schematics` project, where the schematics run, as `npm run … --prefix schematics` ran them.
 */
const SCHEMATICS_DIR = resolve(SCHEMATICS_DIST, '..');

/**
 * Root of the repository, where the tests and the final install run.
 */
const REPOSITORY_ROOT = resolve(SCHEMATICS_DIR, '..');

/**
 * Accepted values of `--bump`, passed to `update-version`.
 */
const BUMPS = ['patch', 'minor', 'major', 'none'];

/**
 * Reads the part of the version to increase from `--bump=patch|minor|major|none` (`npm run deploy -- --bump=minor`),
 * `patch` by default as the release always did. `none` releases the version already in the `package.json` files, to
 * finish a release stopped halfway: the steps skip what is already done (published packages, extension, commit, tag).
 *
 * Any other argument stops the release, since a mistyped one would release a patch: `--bump none`, `--bumb=none`, or
 * `npm run deploy --bump=none`, whose `--bump` npm keeps for itself (`npm_config_bump`) without the `--`.
 *
 * @returns The value of `--bump` for `update-version`.
 */
function readBump(): string {
  if (process.env['npm_config_bump'] !== undefined) {
    console.error('❌ npm took --bump for itself: pass it after --, as in npm run deploy -- --bump=none');
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const others = args.filter(argument => !argument.startsWith('--bump='));
  if (others.length || args.length > 1) {
    console.error(`❌ Invalid arguments: ${args.join(' ')}\n   The release takes at most --bump=<value>, with one of ${BUMPS.join(', ')}`);
    process.exit(1);
  }

  const bump = args.length ? args[0].slice('--bump='.length) : 'patch';
  if (!BUMPS.includes(bump)) {
    console.error(`❌ Invalid bump value: '${bump}'\n   Accepted values: ${BUMPS.join(', ')}`);
    process.exit(1);
  }

  return bump;
}

/**
 * Tells whether the lockfile does not carry the version of the root `package.json` yet: a release stopped before the
 * install updating it, finished with `none`.
 *
 * @returns `true` when the lockfile lags behind the root `package.json`.
 */
function lockfileLags(): boolean {
  const { version } = JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'package.json'), { encoding: 'utf-8' })) as { version?: string };
  const lockfile = JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'package-lock.json'), { encoding: 'utf-8' })) as { version?: string, packages?: Record<string, { version?: string }> };
  return lockfile.version !== version || lockfile.packages?.['']?.version !== version;
}

/**
 * Creates the step running a compiled schematic.
 *
 * @param label - What the step does.
 * @param script - The name of the schematic, without extension.
 * @param args - The arguments of the schematic.
 * @returns The step.
 */
function schematic(label: string, script: string, args: string[] = []): DeployStep {
  return { label, command: 'node', args: [resolve(SCHEMATICS_DIST, `${script}.js`), ...args], cwd: SCHEMATICS_DIR };
}

/**
 * Lists the steps of the release, in the order they run: every check comes before the first change (the version), so
 * a release failing a check changes nothing; the commit of the release comes after the install updating the lockfile
 * and after the packages are built and packed, so a build failing leaves no commit, and the tag after the commit, so it
 * names the commit holding its version. The packages and the extension are published last: a version on npm always has
 * its commit and its tag, and a publication failing is finished with `none`, which skips the commit and the tag made.
 *
 * With `none` the version is not updated: the release finishes one stopped halfway, and the later steps skip what is
 * already done. The lockfile is updated only when it lags behind the version, the release having stopped before its
 * install: once the commit is made it carries the version, and an install could still change it.
 *
 * @param bump - The part of the version to increase, or `none`.
 * @returns The steps.
 */
function listSteps(bump: string): DeployStep[] {
  const checks: DeployStep[] = [
    schematic('Check where the release starts from', 'check-release', [`--bump=${bump}`]),
    schematic('Check the token of the VS Code extension', 'publish-extension', ['--check']),
    schematic('Check the dependencies of the packages', 'check-dependencies'),
    schematic('Check the language server of the Claude plugin', 'check-claude-plugin'),
    schematic('Type-check the specs', 'typecheck-specs'),
    { label: 'Run the tests', command: 'node', args: [resolve(REPOSITORY_ROOT, 'node_modules/vitest/vitest.mjs'), 'run'], cwd: REPOSITORY_ROOT },
    schematic('Type-check the packages', 'typecheck-projects')
  ];
  const release: DeployStep[] = [
    schematic('Build the packages', 'build-projects'),
    schematic('Pack the packages', 'pack-projects'),
    schematic('Commit and push the release', 'commit-release'),
    schematic('Tag the release', 'tag-release'),
    schematic('Publish the packages', 'publish'),
    schematic('Publish the VS Code extension', 'publish-extension')
  ];

  // The root depends on no package of the repository: the install only writes the new version into the lockfile.
  // Without the scripts of the dependencies, as every install of the repository and of its workflows
  const lockfile: DeployStep = { label: 'Update the lockfile', command: 'npm', args: ['i', '--ignore-scripts'], cwd: REPOSITORY_ROOT };
  if (bump === 'none') {
    return checks.concat(lockfileLags() ? lockfile : [], release);
  }

  return checks.concat(schematic('Update the version', 'update-version', [`--bump=${bump}`]), lockfile, release);
}

/**
 * Runs a step, its output going to the terminal, and stops the release when it fails.
 *
 * @param step - The step.
 * @param index - The position of the step, from 0.
 * @param count - The number of steps.
 */
function runStep(step: DeployStep, index: number, count: number): void {
  console.log(`\n▶ [${index + 1}/${count}] ${step.label}\n`);
  const executable = step.command === 'node' ? process.execPath : 'npm';
  // npm is a script (npm.cmd) on Windows, which only a shell runs
  const result = spawnSync(executable, step.args, { cwd: step.cwd, stdio: 'inherit', shell: step.command === 'npm' && process.platform === 'win32' });
  if (result.status !== 0) {
    const reason = result.error ? result.error.message : result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
    console.error(`\n❌ Release stopped at "${step.label}" (${reason})`);
    process.exit(result.status || 1);
  }
}

/**
 * Releases the packages, the VS Code extension and the tag of the version, step after step (see `listSteps`). The
 * schematics are compiled first by the `deploy` script of the root `package.json`, which runs this one.
 */
function deploy(): void {
  const steps = listSteps(readBump());
  for (let i = 0; i < steps.length; i++) {
    runStep(steps[i], i, steps.length);
  }

  console.log('\n✅ Release completed');
}

deploy();
