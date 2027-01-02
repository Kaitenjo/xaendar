import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { DeployStep } from './types/deploy-step.type.js';

/**
 * Directory of the schematics, the one of this script: `schematics/dist`, where they are compiled, or `schematics/src`,
 * whose ones the job `release` of `release.yml` runs with Node alone.
 */
const SCRIPTS_DIR = import.meta.dirname;

/**
 * Directory of the `schematics` project, where the schematics run, as `npm run … --prefix schematics` ran them.
 */
const SCHEMATICS_DIR = resolve(SCRIPTS_DIR, '..');

/**
 * Root of the repository, where the tests run and the lockfile is.
 */
const REPOSITORY_ROOT = resolve(SCHEMATICS_DIR, '..');

/**
 * Accepted values of `--bump`, passed to `update-version`.
 */
const BUMPS = ['patch', 'minor', 'major', 'none'];

/**
 * The step whose commit `none` finishes the release from: one stopped before it is started again with its bump.
 */
const COMMIT_STEP = 'Commit and push the release';

/**
 * The changelog on the site: its section of a release may be longer than what the page of one on GitHub can hold.
 */
const CHANGELOG_URL = 'https://xaendar.eu/en/reference/changelog';

/**
 * The jobs of `release.yml` running a part of the release, each `--job=` names one.
 */
const JOBS = ['pack', 'release'] as const;

/**
 * A job of `release.yml` running a part of the release: `pack`, which runs the tools of the repository without any
 * credential, and `release`, which has the credentials and runs Node, git and npm alone.
 */
type Job = typeof JOBS[number];

/**
 * The arguments of the release.
 */
type DeployArguments = {
  /**
   * The part of the version to increase, or `none`.
   */
  bump: string;

  /**
   * Whether it publishes a version to try before the release, `1.6.0-rc.9`.
   */
  candidate: boolean;

  /**
   * The job of `release.yml` whose steps run, every step without one.
   */
  job?: Job;
};

/**
 * Reads the arguments of the release: the part of the version to increase, `--bump=patch|minor|major|none`
 * (`npm run deploy -- --bump=minor`), which has no default, since only who starts the release knows what its version
 * promises to the projects updating to it, and `--job=pack|release`. `none` releases the version already in the
 * `package.json` files, to finish a release stopped halfway: the steps skip what is already done (published packages,
 * extension, commit, tag). `--job` runs the steps of a job of `release.yml` alone (see `listSteps`).
 *
 * Any other argument, or one given twice, stops the release: `--bump none`, `--bumb=none`, or
 * `npm run deploy --bump=none`, whose `--bump` npm keeps for itself (`npm_config_bump`) without the `--`, as it does
 * with `--job` (`npm_config_job`) and `--candidate` (`npm_config_candidate`).
 *
 * `--candidate=true` publishes a version to try before the release, `1.6.0-rc.9`, under the tag `next` of npm. It is refused
 * with `none`, which has no version to number, and without `--job`: its number is the one of the run of `release.yml`.
 *
 * @returns The arguments.
 */
function readArguments(): DeployArguments {
  for (const name of ['bump', 'candidate', 'job']) {
    if (process.env[`npm_config_${name}`] !== undefined) {
      console.error(`❌ npm took --${name} for itself: pass it after --, as in npm run deploy -- --bump=none`);
      process.exit(1);
    }
  }

  const args = process.argv.slice(2);
  const bumps = args.filter(argument => argument.startsWith('--bump='));
  const jobs = args.filter(argument => argument.startsWith('--job='));
  const job = JOBS.find(name => jobs[0] === `--job=${name}`);
  const candidates = args.filter(argument => argument === '--candidate=true' || argument === '--candidate=false');
  if (bumps.length !== 1 || jobs.length !== (job ? 1 : 0) || candidates.length > 1 || bumps.length + jobs.length + candidates.length !== args.length) {
    console.error(`❌ Missing or invalid arguments: ${args.join(' ')}\n   The release needs --bump=<value>, with one of ${BUMPS.join(', ')}, and may take --candidate=<true or false> and --job=<name>, with one of ${JOBS.join(', ')}, each once`);
    process.exit(1);
  }

  const bump = bumps[0].slice('--bump='.length);
  if (!BUMPS.includes(bump)) {
    console.error(`❌ Invalid bump value: '${bump}'\n   Accepted values: ${BUMPS.join(', ')}`);
    process.exit(1);
  }

  const candidate = candidates[0] === '--candidate=true';
  if (candidate && (bump === 'none' || !job)) {
    console.error('❌ A candidate is published by release.yml alone, with the bump of the release it tries: one stopped halfway is finished by running its failed jobs again');
    process.exit(1);
  }

  return { bump, candidate, job };
}

/**
 * Tells whether the lockfile does not carry the version of the root `package.json` yet: a release stopped before the
 * step updating it, finished with `none`.
 *
 * @returns `true` when the lockfile lags behind the root `package.json`.
 */
function lockfileLags(): boolean {
  const { version } = JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'package.json'), { encoding: 'utf-8' })) as { version?: string };
  const lockfile = JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'package-lock.json'), { encoding: 'utf-8' })) as { version?: string, packages?: Record<string, { version?: string }> };
  return lockfile.version !== version || lockfile.packages?.['']?.version !== version;
}

/**
 * Creates the step running a schematic.
 *
 * @param label - What the step does.
 * @param script - The name of the schematic, without extension.
 * @param args - The arguments of the schematic.
 * @returns The step.
 */
function schematic(label: string, script: string, args: string[] = []): DeployStep {
  return { label, command: 'node', args: [resolve(SCRIPTS_DIR, `${script}${extname(import.meta.filename)}`), ...args], cwd: SCHEMATICS_DIR };
}

/**
 * Lists the steps of the release, in the order they run: every check comes before the first change (the version), so
 * a release failing a check changes nothing; the commit of the release comes after the lockfile is updated and after
 * the packages are built, packed and tried once installed, so a build failing leaves no commit nor a version on npm
 * that does not work, and the tag after the commit, so it names the commit holding its version. The packages and the
 * extension are published last: a version on npm always has its commit and its tag, and a publication failing is
 * finished with `none`, which skips the commit and the tag made.
 *
 * The changelog is written once the version is: the changes of `changelog/unreleased` go under it, into the files the
 * commit of the release holds (see `release-changelog`), before the build, since the VS Code extension takes its own
 * from them.
 *
 * With `none` the version is not updated: the release finishes one stopped halfway, and the later steps skip what is
 * already done. The lockfile is updated only when it lags behind the version, the release having stopped before: once
 * the commit is made it carries the version, and npm could still change it.
 *
 * On a computer every step runs. In `release.yml` a program of the build could publish in the name of the owner, so the
 * ones the lockfile installs never run where the credentials are, and each job has its steps: `pack` writes the version
 * and the changelog and leaves the packages in `output`; `release`, from the same commit, writes the same version, the
 * same changelog and the lockfile, checks that those are the packages of the release, commits, tags and publishes them.
 * The other checks are the CI (`ci.yml`), which runs before; the packages are tried by `pack` once their files can no
 * longer change, and the extension is published by two jobs of its own, one per registry.
 *
 * A candidate has the same checks, and no step writing on the repository: neither commit, tag, lockfile nor changelog. `main`
 * stays at the version before, so the release that follows takes the same bump, and the catalog of the Claude plugin, read
 * from `main`, never names a candidate.
 *
 * @param args - The arguments of the release.
 * @returns The steps.
 */
function listSteps({ bump, candidate, job }: DeployArguments): DeployStep[] {
  const checkRelease = schematic('Check where the release starts from', 'check-release', [`--bump=${bump}`]);
  const checkPublishers = schematic('Check that npm lets the packages be published', 'publish', ['--check']);
  const checkChangelog = schematic('Check the changes to write into the changelog', 'release-changelog', ['--check', `--bump=${bump}`]);
  const version = bump === 'none' ? [] : [schematic('Update the version', 'update-version', [`--bump=${bump}`, ...candidate ? ['--candidate'] : []])];
  const changelog = schematic('Write the changelog', 'release-changelog');
  // The root depends on no package of the repository: only the new version is written, and nothing is installed
  const lockfile: DeployStep = { label: 'Update the lockfile', command: 'npm', args: ['i', '--package-lock-only', '--ignore-scripts'], cwd: REPOSITORY_ROOT };
  const texts = [
    ...version,
    // After the version it is written under; with `none` too, for a release stopped before it: it writes nothing once done
    changelog,
    ...bump !== 'none' || lockfileLags() ? [lockfile] : []
  ];
  const pack = [
    schematic('Build the packages', 'build-projects'),
    schematic('Pack the packages', 'pack-projects')
  ];
  const publish = [
    schematic(COMMIT_STEP, 'commit-release'),
    schematic('Tag the release', 'tag-release'),
    schematic('Publish the packages', 'publish')
  ];

  if (candidate) {
    return job === 'pack'
      ? [checkRelease, checkChangelog, ...version, ...pack]
      : [checkRelease, checkPublishers, ...version, schematic('Check the packages packed', 'check-packed'), schematic('Publish the packages', 'publish')];
  }

  switch (job) {
    case 'pack':
      return [checkRelease, checkChangelog, ...version, changelog, ...pack];

    case 'release':
      return [checkRelease, checkPublishers, ...texts, schematic('Check the packages packed', 'check-packed'), ...publish];

    default:
      return [
        checkRelease,
        schematic('Check the token of the VS Code extension', 'publish-extension', ['--check']),
        checkPublishers,
        schematic('Check the dependencies of the packages', 'check-dependencies'),
        checkChangelog,
        schematic('Check the language server of the Claude plugin', 'check-claude-plugin'),
        schematic('Type-check the specs', 'typecheck-specs'),
        { label: 'Run the tests', command: 'node', args: [resolve(REPOSITORY_ROOT, 'node_modules/vitest/vitest.mjs'), 'run'], cwd: REPOSITORY_ROOT },
        schematic('Type-check the packages', 'typecheck-projects'),
        ...texts,
        ...pack,
        schematic('Install and try the packages packed', 'check-install'),
        ...publish,
        schematic('Publish the VS Code extension', 'publish-extension'),
        schematic('Publish the VS Code extension on Open VSX', 'publish-open-vsx')
      ];
  }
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
 * Reads the version of the root `package.json`, the one the release has written.
 *
 * @returns The version.
 */
function readVersion(): string {
  const { version } = JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'package.json'), { encoding: 'utf-8' })) as { version: string };
  return version;
}

/**
 * Writes the command creating the page of the release on GitHub, which tells those who follow the repository of the new
 * version. The owner runs it: created by a workflow, the page would be signed by `github-actions`.
 *
 * @returns The command.
 */
function createAnnouncement(): string {
  const version = readVersion();
  return `gh release create xaendar--v${version} --verify-tag --title ${version} --notes ${CHANGELOG_URL}`;
}

/**
 * Writes the commands trying a candidate, in a project, in a new one and in VS Code, whose extension it does not publish. They
 * name its version, never `next`: the tag stays on the last candidate once the release is out. The artifact goes into a folder of
 * its own, from whichever folder: a release does not start from a repository with its files in it.
 *
 * @returns The commands.
 */
function createTrial(): string {
  const { GITHUB_RUN_ID, GITHUB_REPOSITORY } = process.env;
  const version = readVersion();
  return [
    `npx @xaendar/cli@${version} update ${version}`,
    `npm create xaendar@${version} my-app`,
    `gh run download ${GITHUB_RUN_ID} --repo ${GITHUB_REPOSITORY} --name packages --dir candidate && code --install-extension candidate/extension.vsix`
  ].join('\n   ');
}

/**
 * Tells what the release leaves when it stops at a step.
 *
 * @param args - The arguments of the release.
 * @param steps - Its steps.
 * @param index - The position of the step, from 0.
 * @returns The end of the sentence saying where it stopped.
 */
function describeLeft({ bump, candidate, job }: DeployArguments, steps: readonly DeployStep[], index: number): string {
  if (candidate) {
    // Its job run again cannot tell what the one before published
    return job === 'release' && index === steps.length - 1 ? ': running the failed jobs again finishes the candidate, or a new one takes its place once main has moved on' : '';
  }

  const commit = steps.findIndex(({ label }) => label === COMMIT_STEP);
  return commit >= 0 && index > commit ? ', its commit made: --bump=none finishes it' : bump === 'none' ? '' : ', having pushed and published nothing';
}

/**
 * Releases the packages, the VS Code extension and the tag of the version, step after step (see `listSteps`), and ends
 * with the command for the owner to announce it, or with the ones to try a candidate. The `deploy` script of the root
 * `package.json` compiles the schematics first, then runs this one.
 */
function deploy(): void {
  const args = readArguments();
  const { candidate, job } = args;
  const steps = listSteps(args);
  for (let i = 0; i < steps.length; i++) {
    runStep(steps[i], i, steps.length, describeLeft(args, steps, i));
  }

  if (candidate && job === 'release') {
    console.log(`\n✅ Candidate published, under the tag next of npm. To try it:\n   ${createTrial()}`);
    return;
  }

  console.log(job === 'pack' ? '\n✅ Packages packed' : `\n✅ Release completed. Its page on GitHub is left to the owner:\n   ${createAnnouncement()}`);
}

deploy();
