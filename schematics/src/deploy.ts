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
 * The flag leaving out the checks the job `checks` of `release.yml` runs before the release, with a token that only
 * reads.
 */
const SKIP_CHECKS = '--skip-checks';

/**
 * The step whose commit `none` finishes the release from: one stopped before it is started again with its bump.
 */
const COMMIT_STEP = 'Commit and push the release';

/**
 * The arguments of the release.
 */
type DeployArguments = {
  /**
   * The part of the version to increase, or `none`.
   */
  bump: string;

  /**
   * Whether the checks already run on the same commit by the job `checks` of `release.yml` are left out.
   */
  skipChecks: boolean;
};

/**
 * Reads the arguments of the release: the part of the version to increase, `--bump=patch|minor|major|none`
 * (`npm run deploy -- --bump=minor`), which has no default, since only who starts the release knows what its version
 * promises to the projects updating to it, and `--skip-checks`. `none` releases the version already in the
 * `package.json` files, to finish a release stopped halfway: the steps skip what is already done (published packages,
 * extension, commit, tag). `--skip-checks` leaves out the checks `release.yml` runs before, in a job of its own (see
 * `listSteps`).
 *
 * Any other argument, or one given twice, stops the release: `--bump none`, `--bumb=none`, or
 * `npm run deploy --bump=none`, whose `--bump` npm keeps for itself (`npm_config_bump`) without the `--`, as it does
 * with `--skip-checks` (`npm_config_skip_checks`).
 *
 * @returns The arguments.
 */
function readArguments(): DeployArguments {
  for (const [name, variable] of [['--bump', 'npm_config_bump'], [SKIP_CHECKS, 'npm_config_skip_checks']]) {
    if (process.env[variable] !== undefined) {
      console.error(`❌ npm took ${name} for itself: pass it after --, as in npm run deploy -- --bump=none ${SKIP_CHECKS}`);
      process.exit(1);
    }
  }

  const args = process.argv.slice(2);
  const bumps = args.filter(argument => argument.startsWith('--bump='));
  const skips = args.filter(argument => argument === SKIP_CHECKS);
  if (bumps.length !== 1 || skips.length > 1 || bumps.length + skips.length !== args.length) {
    console.error(`❌ Missing or invalid arguments: ${args.join(' ')}\n   The release needs --bump=<value>, with one of ${BUMPS.join(', ')}, and may take ${SKIP_CHECKS}, each once`);
    process.exit(1);
  }

  const bump = bumps[0].slice('--bump='.length);
  if (!BUMPS.includes(bump)) {
    console.error(`❌ Invalid bump value: '${bump}'\n   Accepted values: ${BUMPS.join(', ')}`);
    process.exit(1);
  }

  return { bump, skipChecks: skips.length > 0 };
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
 * and after the packages are built, packed and tried once installed, so a build failing leaves no commit nor a version
 * on npm that does not work, and the tag after the commit, so it names the commit holding its version. The packages and
 * the extension are published last: a version on npm always has its commit and its tag, and a publication failing is
 * finished with `none`, which skips the commit and the tag made.
 *
 * The changelog is written once the version is: the changes of `changelog/unreleased` go under it, into the files the
 * commit of the release holds (see `release-changelog`).
 *
 * With `none` the version is not updated: the release finishes one stopped halfway, and the later steps skip what is
 * already done. The lockfile is updated only when it lags behind the version, the release having stopped before its
 * install: once the commit is made it carries the version, and an install could still change it.
 *
 * With `skipChecks` the checks the job `checks` of `release.yml` runs on the same commit, with a token that only reads,
 * are left out: the server of the Claude plugin, the type-checks and the tests, the ones running the code of the
 * repository and every tool it tests with. The checks of where the release starts from, of the token of the extension
 * and of what npm lets this release publish read its state, and the fixes of `check-dependencies` go into its commit: they stay.
 *
 * @param bump - The part of the version to increase, or `none`.
 * @param skipChecks - Whether the checks of the job `checks` are left out.
 * @returns The steps.
 */
function listSteps(bump: string, skipChecks: boolean): DeployStep[] {
  const checks: DeployStep[] = [
    schematic('Check where the release starts from', 'check-release', [`--bump=${bump}`]),
    schematic('Check the token of the VS Code extension', 'publish-extension', ['--check']),
    schematic('Check that npm lets the packages be published', 'publish', ['--check']),
    schematic('Check the dependencies of the packages', 'check-dependencies'),
    schematic('Check the changes to write into the changelog', 'release-changelog', ['--check', `--bump=${bump}`])
  ];
  if (!skipChecks) {
    checks.push(
      schematic('Check the language server of the Claude plugin', 'check-claude-plugin'),
      schematic('Type-check the specs', 'typecheck-specs'),
      { label: 'Run the tests', command: 'node', args: [resolve(REPOSITORY_ROOT, 'node_modules/vitest/vitest.mjs'), 'run'], cwd: REPOSITORY_ROOT },
      schematic('Type-check the packages', 'typecheck-projects')
    );
  }

  const release: DeployStep[] = [
    schematic('Build the packages', 'build-projects'),
    schematic('Pack the packages', 'pack-projects'),
    schematic('Install and try the packages packed', 'check-install'),
    schematic(COMMIT_STEP, 'commit-release'),
    schematic('Tag the release', 'tag-release'),
    schematic('Publish the packages', 'publish'),
    schematic('Publish the VS Code extension', 'publish-extension')
  ];

  // The root depends on no package of the repository: the install only writes the new version into the lockfile.
  // Without the scripts of the dependencies, as every install of the repository and of its workflows
  const lockfile: DeployStep = { label: 'Update the lockfile', command: 'npm', args: ['i', '--ignore-scripts'], cwd: REPOSITORY_ROOT };
  // After the version it is written under; with `none` too, for a release stopped before it: it writes nothing once done
  const changelog = schematic('Write the changelog', 'release-changelog');
  if (bump === 'none') {
    return checks.concat(changelog, lockfileLags() ? lockfile : [], release);
  }

  return checks.concat(schematic('Update the version', 'update-version', [`--bump=${bump}`]), changelog, lockfile, release);
}

/**
 * Runs a step, its output going to the terminal, and stops the release when it fails.
 *
 * @param step - The step.
 * @param index - The position of the step, from 0.
 * @param count - The number of steps.
 * @param left - What the release leaves when it stops there, for who runs it again.
 */
function runStep(step: DeployStep, index: number, count: number, left: string): void {
  console.log(`\n▶ [${index + 1}/${count}] ${step.label}\n`);
  const executable = step.command === 'node' ? process.execPath : 'npm';
  // npm is a script (npm.cmd) on Windows, which only a shell runs
  const result = spawnSync(executable, step.args, { cwd: step.cwd, stdio: 'inherit', shell: step.command === 'npm' && process.platform === 'win32' });
  if (result.status !== 0) {
    const reason = result.error ? result.error.message : result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
    console.error(`\n❌ Release stopped at "${step.label}" (${reason})${left}`);
    process.exit(result.status || 1);
  }
}

/**
 * Releases the packages, the VS Code extension and the tag of the version, step after step (see `listSteps`). The
 * schematics are compiled first by the `deploy` script of the root `package.json`, which runs this one.
 */
function deploy(): void {
  const { bump, skipChecks } = readArguments();
  const steps = listSteps(bump, skipChecks);
  const commit = steps.findIndex(({ label }) => label === COMMIT_STEP);
  for (let i = 0; i < steps.length; i++) {
    runStep(steps[i], i, steps.length, i > commit ? ', its commit made: --bump=none finishes it' : bump === 'none' ? '' : ', having pushed and published nothing');
  }

  console.log('\n✅ Release completed');
}

deploy();
