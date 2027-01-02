import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import type { PackageJson } from 'type-fest';
import { listEntries, listFiles } from './lib/package-entries.ts';
import { startRegistry } from './lib/package-registry.ts';
import { readPackedPackages, type PackedPackage } from './lib/packed-packages.ts';
import { createReadmeFiles } from './lib/readme-examples.ts';
import { tryLanguageServer, writeServerProject } from './lib/try-language-server.ts';

/**
 * The package managers an application is also installed with, besides npm: pnpm, whose packages reach only what they
 * declare, and yarn, which installs no peer by itself.
 */
const PACKAGE_MANAGERS = ['pnpm@11.29.1', 'yarn@1.22.22'];

/**
 * The README of the repository, whose examples the application holds. The scripts run from the `schematics` directory.
 */
const README = '../README.md';

/**
 * How many lines of what a failed command printed are shown, from the last one.
 */
const SHOWN_LINES = 40;

/**
 * The port the production server of the application is started on.
 */
const SERVER_PORT = 4391;

/**
 * How many times the production server is asked for a page while it starts, one every 200 milliseconds.
 */
const SERVER_ATTEMPTS = 100;

/**
 * Creates the environment of the commands: the one of a user installing from the registry. The settings npm gives the
 * scripts it runs are taken out, and the programs of the repository too, which a project must find in its own packages.
 *
 * @param registry - The address of the registry.
 * @param folder - The folder the packages are cached in: the ones of another run, with the same version, are not found,
 *   and neither will who installs that version from npm on this computer find these.
 * @returns The variables of the environment.
 */
function createEnvironment(registry: string, folder: string): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([name]) => !name.toLowerCase().startsWith('npm_'));
  const settings = { registry, cache: join(folder, 'cache'), ignore_scripts: 'true', audit: 'false', fund: 'false', update_notifier: 'false' };
  return {
    ...Object.fromEntries(inherited),
    ...Object.fromEntries(Object.entries(settings).map(([name, value]) => [`npm_config_${name}`, value])),
    // yarn and pnpm have caches of their own
    YARN_CACHE_FOLDER: join(folder, 'yarn-cache'),
    XDG_CACHE_HOME: join(folder, 'cache'),
    XDG_DATA_HOME: join(folder, 'data'),
    PATH: process.env['PATH']!.split(delimiter).filter(entry => !entry.includes('node_modules')).join(delimiter)
  };
}

/**
 * Runs a command through the shell and prints how it went, with the end of its output when it fails.
 *
 * @param label - What the command does.
 * @param command - The command.
 * @param cwd - The folder it runs in.
 * @param env - The variables of its environment.
 * @param accept - Whether it is fine that it fails, given its output.
 * @returns `true` when it went well.
 */
async function run(label: string, command: string, cwd: string, env: NodeJS.ProcessEnv, accept: (output: string) => boolean = () => false): Promise<boolean> {
  const start = Date.now();
  // Not spawnSync: the registry is served by this process
  const child = spawn(command, { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', data => output += data);
  child.stderr.on('data', data => output += data);
  const status = await new Promise<number | null>(done => child.on('close', done));
  const passed = status === 0 || accept(output);
  console.log(`${passed ? '✅' : '❌'} ${label} (${Math.round((Date.now() - start) / 1000)} s)`);
  if (!passed) {
    console.log(output.trimEnd().split('\n').slice(-SHOWN_LINES).map(line => `   ${line}`).join('\n'));
  }

  return passed;
}

/**
 * Installs every package in one project and checks each of them: the files its `package.json` names are there, its
 * entries type-check with the declarations of the packages checked too, what it imports from the others exists, and it
 * depends on every package it imports.
 *
 * @param packages - The packages packed.
 * @param folder - The folder to create the project in.
 * @param env - The variables of the environment of the commands.
 * @returns `true` when every check passes.
 */
async function checkPackages(packages: readonly PackedPackage[], folder: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const project = join(folder, 'packages');
  mkdirSync(project);
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }');
  // The versions the packages are built with
  const { dependencies, devDependencies } = JSON.parse(readFileSync('../package.json', 'utf-8')) as PackageJson;
  const tools = ['typescript', 'vite', '@types/node'].map(name => `"${name}@${{ ...dependencies, ...devDependencies }[name]}"`);
  if (!await run(`Install the ${packages.length} packages`, `npm install ${packages.map(({ packageJson }) => packageJson.name).concat(tools).join(' ')}`, project, env)) {
    return false;
  }

  const missing = packages.flatMap(({ packageJson }) => listFiles(packageJson).filter(file => !existsSync(join(project, 'node_modules', packageJson.name, file))).map(file => `${packageJson.name}: ${file}`));
  console.log(missing.length ? `❌ Files their package.json names are missing\n   ${missing.join('\n   ')}` : '✅ The files their package.json names are there');

  const entries = packages.flatMap(({ packageJson }) => listEntries(packageJson));
  writeFileSync(join(project, 'entries.ts'), entries.map((entry, index) => `export * as entry${index} from '${entry}';\n`).join(''));
  // The strictest options a project may turn on: an error in a declaration of a package is one the project cannot fix.
  // The declarations of the packages of the others may want more than a project installs, as the ones of React of Storybook
  const typed = await run(
    `Type-check the ${entries.length} entries with exactOptionalPropertyTypes, without skipLibCheck`,
    'npx --no-install tsc --noEmit --strict --exactOptionalPropertyTypes --target esnext --module esnext --moduleResolution bundler --lib esnext,dom,dom.iterable --types node --skipLibCheck false --pretty false entries.ts',
    project, env,
    output => /error TS\d+/.test(output) && !/^(?:entries\.ts|node_modules\/@xaendar\/|error )/m.test(output)
  );

  // As a project of the templates of Vite: its lib stops before Disposable, and skipLibCheck hides the type it would be
  // missing from, which becomes any
  writeFileSync(join(project, 'disposable.ts'), `import type { Injector } from '@xaendar/di';
declare const injector: Injector;
injector[Symbol.dispose]();
// @ts-expect-error a type, not any
injector.unknown;
`);
  const disposable = await run(
    'Type-check an entry using Disposable with an older lib',
    'npx --no-install tsc --noEmit --strict --target es2022 --module esnext --moduleResolution bundler --lib es2023,dom,dom.iterable --typeRoots none --skipLibCheck --pretty false disposable.ts',
    project, env
  );

  // As the tsconfig.json of a project for its vite.config.ts: the declarations it reaches name no type of the DOM
  writeFileSync(join(project, 'vite.config.ts'), `import { xaendarPlugin } from '@xaendar/build-tools';
import { defineConfig } from 'vite';
export default defineConfig({ plugins: [xaendarPlugin()] });
`);
  const node = await run(
    'Type-check a vite.config.ts with the types of Node alone, without skipLibCheck',
    'npx --no-install tsc --noEmit --strict --target esnext --module esnext --moduleResolution bundler --lib esnext --types node --skipLibCheck false --pretty false vite.config.ts',
    project, env
  );

  // The packages of the others stay out: only the imports of the ones of Xaendar must resolve. npm installs side by side
  // what a package depends on and what it does not, so each import must be of a package its package.json names too
  const declared = packages.map(({ packageJson: { name, dependencies, peerDependencies } }) => [name, [name, ...Object.keys({ ...dependencies, ...peerDependencies })]]);
  writeFileSync(join(project, 'bundle.mjs'), `import { writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { build } from 'vite';
const declared = new Map(${JSON.stringify(declared)});
const problems = new Set();
function external(id, importer) {
  const [, owner] = /.*\\/node_modules\\/(@xaendar\\/[^/]+)\\//.exec(importer?.replaceAll('\\\\', '/')) ?? [];
  const [name] = /^(?:@[\\w.-]+\\/)?[\\w-][\\w.-]*(?=\\/|$)/.exec(id) ?? [];
  if (owner && name && !isBuiltin(id) && !declared.get(owner).includes(name)) {
    problems.add(\`\${owner} imports \${name}, which its package.json does not name\`);
  }

  return !/^(?:@xaendar\\/|[./]|[A-Za-z]:)/.test(id);
}

for (const entry of ${JSON.stringify(entries)}) {
  writeFileSync('entry.js', \`export * from '\${entry}';\`);
  await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, target: 'esnext', lib: { entry: 'entry.js', formats: ['es'], fileName: 'entry' }, rolldownOptions: { external } }
  }).catch(error => problems.add(\`\${entry}: \${error.message}\`));
}

if (problems.size) {
  console.error(Array.from(problems).join('\\n'));
  process.exit(1);
}
`);
  const bundled = await run('Bundle each entry, its imports resolved and named by the package.json of its package', 'node bundle.mjs', project, env);
  return !missing.length && typed && disposable && node && bundled;
}

/**
 * Starts the production server of an application built, on the Node running this script, and asks it for a page and for
 * one that does not exist.
 *
 * @param project - The folder of the application.
 * @param env - The variables of the environment of the server.
 * @returns `true` when the server renders both, each with its status.
 */
async function checkServer(project: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const label = `Render the pages with server.ts on Node ${process.versions.node}`;
  const server = spawn(process.execPath, ['server.ts'], { cwd: project, env: { ...env, PORT: String(SERVER_PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout.on('data', data => output += data);
  server.stderr.on('data', data => output += data);
  try {
    const address = `http://localhost:${SERVER_PORT}`;
    for (let attempt = 0; attempt < SERVER_ATTEMPTS && server.exitCode === null; attempt++) {
      await setTimeout(200);
      const page = await fetch(`${address}/`).catch(() => null);
      if (!page) {
        continue;
      }

      const missing = await fetch(`${address}/nowhere`);
      const rendered = [await page.text(), await missing.text()].every(html => html.includes('shadowrootmode'));
      if (page.status === 200 && missing.status === 404 && rendered) {
        console.log(`✅ ${label}`);
        return true;
      }

      output += `\n/ answers ${page.status} and /nowhere ${missing.status}, ${rendered ? 'both' : 'not both'} rendered`;
      break;
    }

    console.log(`❌ ${label}\n${output.trim().split('\n').slice(-SHOWN_LINES).map(line => `   ${line}`).join('\n')}`);
    return false;
  } finally {
    server.kill();
  }
}

/**
 * Runs the language server as an editor does, with the command of the CLI the application installed, in a project inside it.
 *
 * @param application - The folder of the application.
 * @returns A promise resolving to whether the server works.
 */
async function checkEditorCommand(application: string): Promise<boolean> {
  const project = join(application, 'language-server');
  mkdirSync(project);
  writeServerProject(project);
  const problems = await tryLanguageServer(project, [join(application, 'node_modules/@xaendar/cli/dist/xd.js'), 'language-server'])
    .catch((error: Error) => [error.message]);
  rmSync(project, { recursive: true, force: true });
  console.log(problems.length ? `❌ Start the language server with xd language-server:\n   ${problems.join('\n   ')}` : '✅ Start the language server with xd language-server');
  return !problems.length;
}

/**
 * Creates an application with `npm create xaendar`, which runs `xd new`, installs and builds it with the other package managers,
 * then adds the examples of the README to it, builds it, renders its pages with its server, tests it and type-checks it.
 *
 * @param registry - The address of the registry.
 * @param folder - The folder to create the application in.
 * @param env - The variables of the environment of the commands.
 * @returns `true` when every check passes.
 */
async function checkApplication(registry: string, folder: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const project = join(folder, 'application');
  if (!await run('Create an application with npm create xaendar', 'npm create --yes xaendar application -- --style css --ssr --routing', folder, env)) {
    return false;
  }

  let passed = true;
  for (const manager of PACKAGE_MANAGERS) {
    const name = manager.slice(0, manager.indexOf('@'));
    const copy = join(folder, name);
    cpSync(project, copy, { recursive: true, filter: source => !['node_modules', 'package-lock.json'].includes(basename(source)) });
    writeFileSync(join(copy, '.npmrc'), `registry=${registry}/\n`);
    passed = await run(`Install the application with ${manager}`, `npx --yes ${manager} install`, copy, env)
      && await run(`Build the application installed with ${name}`, 'npx --no-install xd build', copy, env)
      && passed;
  }

  for (const [name, content] of Object.entries(createReadmeFiles(readFileSync(README, 'utf8')))) {
    const path = join(project, 'src', name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }

  passed = await run('Build the application, with the examples of the README', 'npx --no-install xd build', project, env)
    && await checkServer(project, env)
    && passed;
  passed = await run('Test the application', 'npx --no-install xd test', project, env) && passed;
  passed = await checkEditorCommand(project) && passed;
  return await run('Type-check the application without skipLibCheck', 'npx --no-install tsc --noEmit -p . --skipLibCheck false', project, env) && passed;
}

/**
 * Tries the packages `pack-projects` packed as a user will have them, before they are published: a version on npm cannot
 * be replaced, and no test of the repository installs them. They are installed from a registry on this computer
 * (`startRegistry`) in projects out of the repository, by npm, pnpm and yarn; the packages of the others come from npm.
 *
 * Exits the process with code `1` when a check fails, after running the others.
 */
async function checkInstall(): Promise<void> {
  const packages = readPackedPackages();
  if (!packages.length) {
    console.error('❌ No package is packed. Please run:\n   npm run build:projects\n   npm run pack:projects');
    process.exit(1);
  }

  const folder = mkdtempSync(join(tmpdir(), 'xaendar-install-'));
  const { server, url } = await startRegistry(packages);
  const env = createEnvironment(`${url}/`, folder);
  const passed = [await checkPackages(packages, folder, env), await checkApplication(url, folder, env)];
  server.close();
  server.closeAllConnections();
  rmSync(folder, { recursive: true, force: true });
  if (passed.includes(false)) {
    console.error('\n❌ The packages do not work once installed: nothing must be published');
    process.exit(1);
  }

  console.log('\n✅ The packages install and work');
}

await checkInstall();
