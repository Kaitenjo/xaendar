import { execSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/**
 * Base path to the distribution folder containing all scoped packages.
 * This script runs from the `schematics` directory, so we go up one level
 * to reach the monorepo root, then into `dist/@xaendar`.
 */
const DIST_FOLDER = '../dist/@xaendar';

/**
 * Projects found in {@link DIST_FOLDER} that are not published to npm: the VS Code extension goes to the Marketplace
 * (`vsce publish`).
 */
const EXCLUDED_PROJECTS = ['vscode-client'];

/**
 * How many times npm is asked the same thing before the release stops: a request that fails, of the many each package
 * takes, would leave the version on npm with some of its packages only.
 */
const ATTEMPTS = 3;

/**
 * The milliseconds between an attempt and the next one, 15 seconds unless `PUBLISH_PAUSE` gives another number.
 */
const PAUSE = Number(process.env['PUBLISH_PAUSE'] ?? 15_000);

/**
 * The milliseconds npm has to serve the packages of a group, 10 minutes unless `PUBLISH_PATIENCE` gives another number:
 * it scans every version before serving it, which takes from one to a few minutes.
 */
const PATIENCE = Number(process.env['PUBLISH_PATIENCE'] ?? 600_000);

/**
 * Tells whether the packages are published by a GitHub Actions workflow through trusted publishing: npm exchanges the
 * OIDC token of the job (`id-token: write`, which sets `ACTIONS_ID_TOKEN_REQUEST_URL`) for a short-lived token at
 * `npm publish`, so there is no login to check and no npm token at all.
 *
 * @returns `true` when the job can request an OIDC token.
 */
function isTrustedPublishing(): boolean {
  return Boolean(process.env['GITHUB_ACTIONS'] && process.env['ACTIONS_ID_TOKEN_REQUEST_URL']);
}

/**
 * Verifies that the current environment is authenticated with npm.
 *
 * Runs `npm whoami` to check for a valid session or token; a workflow publishing through trusted publishing has none
 * to check (see {@link isTrustedPublishing}).
 * Exits the process with code `1` if authentication fails.
 *
 * @example
 * checkAuth(); // logs "Logged in as: yourname" or exits with an error
 */
function checkAuth(): void {
  if (isTrustedPublishing()) {
    console.log('✅ Trusted publishing: npm authenticates the workflow through OIDC');
    return;
  }

  try {
    const user = execSync('npm whoami', { stdio: 'pipe' }).toString().trim();
    console.log(`✅ Logged in as: ${user}`);
  } catch {
    console.error('❌ You are not logged in to npm. Please run:');
    console.error('   npm login');
    console.error('   or set NPM_TOKEN in your environment');
    process.exit(1);
  }
}

/**
 * The fields of the `package.json` of a built package this script reads.
 */
interface BuiltPackageJson {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/**
 * Reads the `package.json` of a built package.
 *
 * @param projectPath - The folder of the built package.
 * @returns Its `package.json`.
 */
function readPackageJson(projectPath: string): BuiltPackageJson {
  return JSON.parse(readFileSync(resolve(projectPath, 'package.json'), { encoding: 'utf-8' })) as BuiltPackageJson;
}

/**
 * Groups the packages to publish so that each group comes after the packages of the release its own ones depend on,
 * their peers (optional ones included) counted: npm makes a version the latest as soon as it serves it, so a package
 * served before the exact versions it pins would not install until they follow. Packages that depend on each other, or
 * on one that does, have no such order: the process exits with code `1`, naming them.
 *
 * @param projects - The folders of the packages to publish, in {@link DIST_FOLDER}.
 * @returns The same folders, in groups, each group after the ones it depends on.
 */
function groupByDependencies(projects: readonly string[]): string[][] {
  const packageJsons = new Map(projects.map(project => [project, readPackageJson(resolve(DIST_FOLDER, project))]));
  const projectsByName = new Map(projects.map(project => [packageJsons.get(project)!.name, project]));
  const dependenciesOf = new Map(projects.map(project => {
    const { dependencies, peerDependencies } = packageJsons.get(project)!;
    return [project, Object.keys({ ...dependencies, ...peerDependencies }).flatMap(name => projectsByName.get(name) ?? [])];
  }));

  const groups: string[][] = [];
  let pending = [...projects];
  while (pending.length) {
    const ready = pending.filter(project => dependenciesOf.get(project)!.every(dependency => !pending.includes(dependency)));
    if (!ready.length) {
      console.error(`❌ No order publishes these packages after their dependencies, as they depend on each other or on one that does: ${pending.map(project => `@xaendar/${project}`).join(', ')}`);
      process.exit(1);
    }

    groups.push(ready);
    pending = pending.filter(project => !ready.includes(project));
  }

  return groups;
}

/**
 * Asks npm something until it answers, {@link ATTEMPTS} times at most, then stops the release.
 *
 * @param ask - Asks it once: gives the answer, or `undefined` when npm failed, having shown why.
 * @param failure - What the release stops for when no attempt gets an answer.
 * @returns The answer.
 */
async function askNpm<T>(ask: () => T | undefined, failure: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const answer = ask();
    if (answer !== undefined) {
      return answer;
    }

    if (attempt === ATTEMPTS) {
      console.error(`❌ ${failure}, after ${ATTEMPTS} attempts. Once npm answers, --bump=none finishes the release`);
      process.exit(1);
    }

    console.log(`⏳ npm failed: trying again in ${PAUSE / 1000} s`);
    await sleep(PAUSE);
  }
}

/**
 * Tells whether npm serves a version. Only its answer that there is none (`E404`) says that it does not: any other
 * failure is of the registry or of the network.
 *
 * @param name - The name of the package.
 * @param version - The version.
 * @returns `true` when the version is served.
 */
function isServed(name: string, version: string): Promise<boolean> {
  return askNpm(() => {
    const { status, stdout, stderr } = spawnSync(`npm view ${name}@${version} version`, { shell: true, encoding: 'utf-8' });
    if (status === 0 || stderr.includes('code E404')) {
      return stdout.trim() === version;
    }

    console.error(stderr);
    return undefined;
  }, `npm does not tell whether ${name}@${version} is published`);
}

/**
 * Publishes a built package. A version npm accepted before is as good as published, although it may not serve it yet:
 * by the run of the release that stopped, or by an attempt whose answer was lost on the way.
 *
 * The terminal stays the one of npm, which asks there for the second factor of who releases from a computer: only the
 * errors it writes are read, then shown.
 *
 * @param name - The name of the package.
 * @param version - Its version.
 * @param projectPath - The folder of the built package.
 */
async function publish(name: string, version: string, projectPath: string): Promise<void> {
  console.log(`🚀 Publishing ${name}...`);
  const message = await askNpm(() => {
    const { status, stderr } = spawnSync('npm publish --access public', { shell: true, cwd: projectPath, encoding: 'utf-8', stdio: ['inherit', 'inherit', 'pipe'] });
    if (stderr.includes('You cannot publish over the previously published versions')) {
      return `⏭️  npm has already accepted ${name}@${version}\n`;
    }

    console.error(stderr);
    return status === 0 ? `✅ ${name} published successfully\n` : undefined;
  }, `Failed to publish ${name}@${version}`);
  console.log(message);
}

/**
 * Waits until npm serves the packages just published, so that the ones depending on them come after them for who
 * installs, whatever time npm takes over each. One it still does not serve after {@link PATIENCE} stops the release.
 *
 * @param versions - The versions published, by the name of their package. It is emptied.
 */
async function waitUntilServed(versions: Map<string, string>): Promise<void> {
  const end = Date.now() + PATIENCE;
  while (true) {
    for (const [name, version] of versions) {
      if (await isServed(name, version)) {
        console.log(`📦 npm serves ${name}@${version}`);
        versions.delete(name);
      }
    }

    if (!versions.size) {
      return;
    }

    if (Date.now() > end) {
      console.error(`❌ npm accepted these packages and does not serve them yet: ${Array.from(versions, ([name, version]) => `${name}@${version}`).join(', ')}. Once it does, --bump=none finishes the release`);
      process.exit(1);
    }

    console.log(`⏳ Waiting for npm to serve ${Array.from(versions.keys()).join(', ')}`);
    await sleep(PAUSE);
  }
}

/**
 * Publishes all packages found in {@link DIST_FOLDER} to the npm registry.
 *
 * Iterates over every subdirectory of the dist folder, treating each as a
 * scoped `@xaendar/*` package, and runs `npm publish --access public` inside it, a group of packages once npm serves
 * the ones it depends on (see {@link groupByDependencies}).
 * A package whose version is already on the registry is skipped, so a release stopped at a later step can run again
 * (`npm run deploy -- --bump=none`) without failing here.
 *
 * Exits the process with code `1` if any package fails to publish, or is not served.
 *
 * @returns A promise that resolves when npm serves all the packages.
 *
 * @example
 * await publishAll();
 * // Publishes @xaendar/types, @xaendar/common, ..., each after its dependencies
 */
async function publishAll(): Promise<void> {
  const projects = readdirSync(DIST_FOLDER).filter(project => !EXCLUDED_PROJECTS.includes(project));
  console.log(`\n📦 Publishing ${projects.length} @xaendar package(s)...\n`);

  for (const group of groupByDependencies(projects)) {
    const published = new Map<string, string>();
    for (const project of group) {
      const projectPath = resolve(DIST_FOLDER, project);
      const { name, version } = readPackageJson(projectPath);
      if (await isServed(name, version)) {
        console.log(`⏭️  ${name}@${version} is already published\n`);
      } else {
        await publish(name, version, projectPath);
        published.set(name, version);
      }
    }

    await waitUntilServed(published);
  }

  console.log('🎉 All packages published successfully!');
}

checkAuth();
await publishAll();
