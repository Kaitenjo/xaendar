import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { PackageJson } from 'type-fest';
import { readPublishedPackages } from './lib/published-projects.ts';

/**
 * The workflow npm lets publish the packages, as `npm trust list` describes it: the job `release` of `release.yml`.
 */
const WORKFLOW = { repository: 'Kaitenjo/xaendar', file: 'release.yml', environment: 'release' };

/**
 * The user npm shows for a version a workflow of GitHub published through its trusted publisher.
 */
const WORKFLOW_USER = 'GitHub Actions <npm-oidc-no-reply@github.com>';

/**
 * The version staged to create a package: nobody installs it, since it is rejected at the end.
 */
const STAGED_VERSION = '0.0.1';

/**
 * The milliseconds between a request and the next one, 2 seconds unless `PREPARE_PAUSE` gives another number: npm limits
 * how many it takes.
 */
const PAUSE = Number(process.env['PREPARE_PAUSE'] ?? 2_000);

/**
 * What a package lacks for the workflow to publish it.
 */
type Preparation = {
  /**
   * The name of the package.
   */
  name: string;

  /**
   * Its `package.json`, when npm has no such package.
   */
  missing: PackageJson | undefined;

  /**
   * The id of the trusted publisher to take away, whose place the one of the workflow takes: the one of the workflow itself,
   * no longer honoured, or the only one, since npm lets the packages of some accounts have no more. The ones of others may
   * have up to 10, and keep them.
   */
  revoked: string | undefined;
};

/**
 * The fields of `npm trust list --json` this script reads.
 */
type Publisher = Partial<typeof WORKFLOW> & {
  id: string;
  permissions?: string[];
};

/**
 * Stops the preparation.
 *
 * @param reason - Why.
 */
function stop(reason: string): never {
  console.error(`❌ ${reason}. Run it again once solved: what is ready stays as it is`);
  process.exit(1);
}

/**
 * Runs a command of npm writing on the registry, or asking the second factor: the terminal is the one of npm.
 *
 * @param command - The command, without `npm`.
 * @param cwd - The folder it runs in.
 */
function runNpm(command: string, cwd?: string): void {
  if (spawnSync(`npm ${command}`, { shell: true, cwd, stdio: 'inherit' }).status !== 0) {
    stop(`npm ${command} failed`);
  }
}

/**
 * Runs a command of npm whose output is read, its errors printed even when this script runs in a silent npm.
 *
 * @param command - The command, without `npm`.
 * @returns What it printed, and how it ended.
 */
function askNpm(command: string): SpawnSyncReturns<string> {
  return spawnSync(`npm ${command} --loglevel=error`, { shell: true, encoding: 'utf-8' });
}

/**
 * Reads who published the versions of a package, the one npm creates it with (see {@link createPackage}) included.
 *
 * @param name - The name of the package.
 * @returns The user of each version, or `undefined` when npm has no such package.
 */
function readVersionUsers(name: string): string[] | undefined {
  const { status, stdout, stderr } = askNpm(`view "${name}@>=0.0.0-0" _npmUser --json`);
  if (status !== 0) {
    return stderr.includes('code E404') ? undefined : stop(`npm does not tell the versions of ${name}: ${stderr}`);
  }

  // npm prints one value alone without an array
  return [JSON.parse(stdout) as string | string[]].flat();
}

/**
 * Tells whether the last candidate of a package came out of the workflow. {@link readVersionUsers} does not tell it: a range
 * matches a pre-release of its own `major.minor.patch` alone, so `>=0.0.0-0` leaves out `1.6.0-rc.9`.
 *
 * @param name - The name of the package, which npm has.
 * @returns `true` when it did, `false` for a package with no candidate too.
 */
function hasWorkflowCandidate(name: string): boolean {
  const { status, stdout, stderr } = askNpm(`view ${name}@next _npmUser --json`);
  if (status !== 0) {
    return stderr.includes('code E404') ? false : stop(`npm does not tell the candidate of ${name}: ${stderr}`);
  }

  // Some versions of npm print nothing for a tag a package does not have
  return stdout.trim() !== '' && JSON.parse(stdout) === WORKFLOW_USER;
}

/**
 * Reads the trusted publishers of a package. npm asks the second factor even to read them, which it does only when its
 * output goes to the terminal: the command then runs there once, and is read after, npm asking nothing more for the five
 * minutes it offers.
 *
 * @param name - The name of the package.
 * @returns Its publishers.
 */
function readPublishers(name: string): Publisher[] {
  const command = `trust list ${name} --json`;
  let answer = askNpm(command);
  if (answer.stderr.includes('code EOTP')) {
    runNpm(command);
    answer = askNpm(command);
  }

  if (answer.status !== 0) {
    stop(`npm does not tell the trusted publishers of ${name}: ${answer.stderr}\n   (when it asks the second factor, choose not to be asked again for 5 minutes)`);
  }

  // npm prints one object after the other, without an array
  return JSON.parse(`[${answer.stdout.trim().replace(/^\}\s+\{$/gm, '}, {')}]`) as Publisher[];
}

/**
 * Finds what the packages lack. A trusted publisher is kept when it is the one of {@link WORKFLOW} and a version came out
 * of a workflow, a candidate too: npm stops honouring, without a word, one that published nothing in its first 2 days, and
 * lists it as the others.
 *
 * @param packageJsons - The packages.
 * @param renewed - The names of the packages whose publisher is made again in any case.
 * @returns What to prepare, without the packages ready.
 */
async function findPreparations(packageJsons: readonly PackageJson[], renewed: readonly string[]): Promise<Preparation[]> {
  const preparations: Preparation[] = [];
  for (const packageJson of packageJsons) {
    const name = packageJson.name!;
    const users = readVersionUsers(name);
    if (!users) {
      preparations.push({ name, missing: packageJson, revoked: undefined });
      continue;
    }

    const publishers = readPublishers(name);
    const own = publishers.find(({ repository, file, environment }) => repository === WORKFLOW.repository && file === WORKFLOW.file && environment === WORKFLOW.environment);
    if (!own?.permissions?.includes('createPackage') || renewed.includes(name) || !users.includes(WORKFLOW_USER) && !hasWorkflowCandidate(name)) {
      preparations.push({ name, missing: undefined, revoked: (own ?? (publishers.length === 1 ? publishers[0] : undefined))?.id });
    }

    await sleep(PAUSE);
  }

  return preparations;
}

/**
 * Creates a package on npm, which lets only an existing one have a trusted publisher: staging a version of a package it
 * does not have, npm creates it with a version of its own holding nothing, `0.0.0-stage`.
 *
 * @param packageJson - The `package.json` of its sources.
 */
function createPackage({ name, description, license, repository }: PackageJson): void {
  const folder = mkdtempSync(join(tmpdir(), 'xaendar-prepare-'));
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, version: STAGED_VERSION, description, license, repository }));
  try {
    runNpm('stage publish --access public', folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Gives a package the trusted publisher of {@link WORKFLOW}, in the place of the one it has.
 *
 * @param preparation - What the package lacks.
 */
async function trustWorkflow({ name, revoked }: Preparation): Promise<void> {
  // One just created takes npm a while to serve
  while (!readVersionUsers(name)) {
    console.log(`⏳ Waiting for npm to serve ${name}`);
    await sleep(PAUSE);
  }

  if (revoked) {
    runNpm(`trust revoke ${name} --id ${revoked}`);
    await sleep(PAUSE);
  }

  runNpm(`trust github ${name} --repo ${WORKFLOW.repository} --file ${WORKFLOW.file} --env ${WORKFLOW.environment} --allow-publish --yes`);
  await sleep(PAUSE);
}

/**
 * Rejects the versions staged to create the packages.
 *
 * @param names - The names of the packages of the repository.
 */
function rejectStagedVersions(names: readonly string[]): void {
  const { status, stdout, stderr } = askNpm('stage list --json');
  if (status !== 0) {
    stop(`npm does not list the staged versions: ${stderr}`);
  }

  for (const { id, packageName, version } of JSON.parse(stdout) as Array<{ id: string, packageName: string, version: string }>) {
    if (version === STAGED_VERSION && names.includes(packageName)) {
      runNpm(`stage reject ${id}`);
    }
  }
}

/**
 * Prepares npm for `release.yml` to publish every package of the repository, from the computer of its owner, logged in
 * (`npm login`) with the second factor: the packages npm does not have are created, the ones whose trusted publisher is
 * missing or no longer honoured get one. Run before the first release of a package, which npm wants within 2 days.
 *
 * It only says what it would do, unless `--go` is given: a package created on npm keeps its name for good. The names
 * given, `@xaendar/core`, get their trusted publisher again, whatever it is.
 */
async function prepareNpm(): Promise<void> {
  const args = process.argv.slice(2);
  const go = args.includes('--go');
  const renewed = args.filter(argument => argument !== '--go');
  const packageJsons = readPublishedPackages();
  const names = packageJsons.map(({ name }) => name!);
  const unknown = renewed.filter(name => !names.includes(name));
  if (unknown.length) {
    stop(`Neither --go nor the name of a package: ${unknown.join(', ')}`);
  }

  if (askNpm('whoami').status !== 0) {
    stop('You are not logged in to npm (npm login)');
  }

  const preparations = await findPreparations(packageJsons, renewed);
  for (const { name, missing, revoked } of preparations) {
    console.log(`${name}: ${missing ? 'created, then ' : revoked ? 'its trusted publisher taken away, then ' : ''}given the trusted publisher of ${WORKFLOW.file}`);
  }

  if (!go) {
    console.log(`\n${preparations.length} package(s) to prepare of ${names.length}${preparations.length ? ': npm run prepare:npm -- --go does it' : ''}`);
    return;
  }

  for (const { missing } of preparations) {
    if (missing) {
      createPackage(missing);
      await sleep(PAUSE);
    }
  }

  for (const preparation of preparations) {
    await trustWorkflow(preparation);
  }

  rejectStagedVersions(names);
  console.log(`\n✅ npm lets ${WORKFLOW.file} publish the ${names.length} packages${preparations.length ? '. Release within 2 days: npm stops honouring a trusted publisher that published nothing by then' : ''}`);
}

await prepareNpm();
