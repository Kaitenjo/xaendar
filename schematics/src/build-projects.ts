import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { build as tsupBuild } from 'tsup';
import { TsConfigJson } from 'type-fest';
import { build as viteBuild } from 'vite';
import { buildExtensionProject } from './lib/build-extension.js';
import { referenceDisposable } from './lib/disposable-reference.js';
import { assertPackageMetadata, completePublishedPackage } from './lib/published-package.js';
import { runInOrder } from './lib/run-in-order.js';
import { sharesTypescript, shareTypescript, writeTypescriptEntry } from './lib/shared-typescript.js';
import { XaendarPackageJson } from './types/xaendar-package-json.type.js';

const projectsPath = '../packages';

/**
 * How many packages are built at the same time, each in a process of its own.
 */
const PARALLEL_BUILDS = Math.min(4, availableParallelism());

/**
 * The memory the process of a package can take, in MB: the declarations of `storybook`, whose entries are read several at a
 * time, need more than the 2 GB Node gives a process on a computer with less than 16 GB.
 */
const BUILD_MEMORY = 4096;

/**
 * Reads and parses the `package.json` of a given package folder.
 */
function getPackageJson(projectName: string): XaendarPackageJson {
  return JSON.parse(readFileSync(resolve(projectsPath, projectName, 'package.json'), { encoding: 'utf-8' }));
}

/**
 * Scans the `../packages` directory and maps each package to the ones of `@xaendar` it depends on.
 *
 * @returns A map of `@xaendar/pkg → [@xaendar/dependency]`, by the names of their folders.
 */
function mapProjectsDependencies(): Map<string, string[]> {
  return new Map(
    readdirSync(projectsPath).map(folder => {
      try {
        const pkg = getPackageJson(folder);
        // A peer such as @xaendar/core of a library is built first too: the library reads its declarations
        const dependencies = Object.keys(Object.assign({}, pkg.dependencies, pkg.peerDependencies));
        return [folder, dependencies.filter(name => name.startsWith('@xaendar/')).map(name => name.replace('@xaendar/', ''))];
      } catch {
        console.warn(`Error while reading package.json for project ${folder}`);
        process.exit(1);
      }
    })
  );
}

/**
 * Builds every package, once the ones it depends on are built, and ends with an error if any is not: its build failed, or
 * the one of a package it waits for did, or never starts (a cycle, a name no folder of `packages` holds). Otherwise
 * `deploy` would publish the others, pinned to versions never published.
 *
 * Each in a process of its own: what TypeScript reads to write the declarations stays in memory until the process ends, so
 * the packages built in one process took more than the 4 GB Node gives it on the runners of GitHub.
 *
 * @returns A promise resolving once nothing is running any more.
 */
async function buildProjects(): Promise<void> {
  const unbuilt = await runInOrder(mapProjectsDependencies(), PARALLEL_BUILDS, buildInProcess);
  unbuilt.forEach((dependencies, name) => {
    console.error(`❌ @xaendar/${name} not built: waiting for ${dependencies.map(dependency => `@xaendar/${dependency}`).join(', ')}`);
    process.exitCode = 1;
  });
}

/**
 * Builds a package in a process of its own, running this script with its name.
 *
 * @param projectName - The folder name of the project.
 * @returns A promise resolving to whether it is built, once the process ends.
 */
function buildInProcess(projectName: string): Promise<boolean> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [`--max-old-space-size=${BUILD_MEMORY}`, import.meta.filename, projectName], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) {
        console.error(`❌ @xaendar/${projectName} fallito: its process ended with ${signal}`);
      }

      if (code !== 0) {
        // The process must end with an error, so that a script running it (such as `deploy`) does not go on
        process.exitCode = 1;
      }

      resolvePromise(code === 0);
    });
  });
}

/**
 * Builds a single package using Vite (browser), tsup (node) or the CLI (library), based on the `xaendar` field in its
 * `package.json`. The packages it depends on must be built already.
 *
 * @param projectName - The folder name of the project (e.g. `"compiler"`).
 * @returns A promise resolving once the package is built.
 * @throws If its `package.json` lacks what npm shows, or its build fails.
 */
async function buildProject(projectName: string): Promise<void> {
  const projectPath = resolve(projectsPath, projectName);
  const pkg = getPackageJson(projectName);
  assertPackageMetadata(projectName, pkg);

  // Skip packages that are not meant to be built independently
  if (pkg.xaendar?.build === false) {
    console.log(`⏭️  Skip: @xaendar/${projectName} (bundled by consumer)`);
    return;
  }

  const target = pkg.xaendar?.library ? 'library' : pkg.xaendar?.target ?? 'browser';
  console.log(`\n▶ Build [${target}]: @xaendar/${projectName}`);

  switch (target) {
    case 'library':
      await buildLibraryProject(projectPath, pkg);
      break;
    case 'browser':
      await buildBrowser(projectPath, pkg.xaendar?.panel);
      break;
    case 'node':
      await buildNode(projectName, projectPath, pkg);
      break;
    case 'extension':
      await buildExtension(projectName, projectPath, pkg);
      break;
  }

  // The extension declares its engine and its license itself, for the Marketplace
  if (target !== 'extension') {
    completePublishedPackage(projectName, pkg);
    referenceDisposable(resolve(projectsPath, '../dist/@xaendar', projectName));
  }

  console.log(`✅ @xaendar/${projectName} completato`);
}

/**
 * Builds a browser package using Vite.
 */
async function buildBrowser(projectPath: string, panel?: string): Promise<void> {
  await viteBuild({
    root: projectPath,
    configFile: resolve(projectPath, 'vite.config.ts'),
  });
  // Once the package is built, which empties its folder
  if (panel) {
    await runCliBuild(resolve(projectsPath, '..'), resolve(projectPath, panel));
  }
}

/**
 * Builds a Node package using tsup.
 *
 * - Entry point: `xaendar.entry` from package.json, defaults to `src/public-api.ts`.
 * - Secondary entries: `xaendar.entries`, each a path of the `exports` of its own (`@xaendar/compiler/extension`), sharing
 *   with the main one the chunks of the code both import, so that a module is evaluated once.
 * - Output: `dist/@xaendar/{projectName}` in the workspace root.
 * - Command: `xaendar.executable`, the `bin` of the published package, named after its file: `src/xd.ts` is `xd`.
 * - Declaration files are emitted unless `xaendar.dts` is explicitly `false`.
 * - TypeScript: the one of the compiler, for every package using both (see `sharesTypescript`).
 */
async function buildNode(projectName: string, projectPath: string, pkg: XaendarPackageJson): Promise<void> {
  const entry = pkg.xaendar?.entry ?? 'src/public-api.ts';
  const outDir = resolve(projectPath, '../../dist/@xaendar', projectName);
  const distDir = resolve(outDir, 'dist');
  const entryPath = resolve(projectPath, entry).replace(/\\/g, '/');

  let dts: Parameters<typeof tsupBuild>[0]['dts'] = false;
  let types: { types: string } | object = {};

  if (pkg.xaendar?.dts !== false) {
    const mainTsConfigPath = resolve(projectsPath, '../tsconfig.json');
    const mainTsConfig: TsConfigJson = JSON.parse(readFileSync(mainTsConfigPath, 'utf-8'));

    dts = {
      compilerOptions: {
        ignoreDeprecations: '6.0',
        rootDir: resolve(projectPath, '../..'),
        paths: Object.entries(mainTsConfig.compilerOptions!.paths!).reduce<Record<string, string[]>>((acc, [key, paths]) => {
          acc[key] = paths.map(p => resolve(projectPath, '../..', `${p}.ts`).replace(/\\/g, '/'));
          return acc;
        }, {}),
        types: ['*']
      }
    };

    types = {
      types: `./dist/${projectName}.d.ts`
    };
  }

  const secondaryEntries = Object.entries(pkg.xaendar?.entries ?? {}).map(([path, module]) => ({ path, name: path.replace(/^\.\//, ''), module }));

  await tsupBuild({
    entry: {
      [projectName]: entryPath,
      ...(pkg.xaendar?.executable && { [readCommand(pkg.xaendar.executable)]: resolve(projectPath, pkg.xaendar.executable).replace(/\\/g, '/') }),
      ...Object.fromEntries(secondaryEntries.map(({ name, module }) => [name, resolve(projectPath, module).replace(/\\/g, '/')]))
    },
    minify: true,
    outDir: distDir,
    format: ['esm'],
    dts,
    sourcemap: false,
    clean: true,
    // The optional peer dependencies (e.g. the stylesheet preprocessors) come from the project using the package
    external: Object.keys(Object.assign({}, pkg.dependencies, pkg.peerDependencies)),
    tsconfig: resolve(projectsPath, '../tsconfig.json')
  });
  const entries: Record<string, object> = Object.fromEntries(secondaryEntries.map(({ path, name }) => [path, {
    ...(dts ? { types: `./dist/${name}.d.ts` } : {}),
    import: `./dist/${name}.js`,
    require: `./dist/${name}.js`
  }]));
  if (projectName === 'compiler') {
    Object.assign(entries, writeTypescriptEntry(distDir));
  }

  const dependencies = sharesTypescript(pkg) ? shareTypescript(pkg, distDir) : pkg.dependencies;
  return writePackageJsonForNodeProject(projectName, pkg, { types, outDir, entries, dependencies });
}

/**
 * Reads the name of a command from the module running it.
 *
 * @param executable - The path of the module, such as `src/xd.ts`.
 * @returns The name, `xd`.
 */
function readCommand(executable: string): string {
  return basename(executable, '.ts');
}

function writePackageJsonForNodeProject(projectName: string, pkg: XaendarPackageJson, options: { types: { types: string } | object, outDir: string, entries: Record<string, object>, dependencies: XaendarPackageJson['dependencies'] }): void {
  const { compilerExtension, signals } = pkg.xaendar ?? {};
  const command = pkg.xaendar?.executable && readCommand(pkg.xaendar.executable);
  const bin = command ? { bin: { [command]: `dist/${command}.js` } } : {};

  const distPkg = {
    name: pkg.name!,
    version: pkg.version!,
    description: pkg.description ?? '',
    author: pkg.author ?? '',
    license: pkg.license ?? 'MIT',
    // npm checks the repository against the one of the workflow publishing with provenance
    repository: pkg.repository,
    type: 'module',
    ...bin,
    exports: {
      '.': {
        ...options.types,
        import: `./dist/${projectName}.js`,
        require: `./dist/${projectName}.js`
      },
      './package.json': './package.json',
      ...options.entries
    },
    main: `./dist/${projectName}.js`,
    ...options.types,
    dependencies: options.dependencies,
    peerDependencies: pkg.peerDependencies,
    peerDependenciesMeta: pkg.peerDependenciesMeta,
    // What the package provides the compiler, as the browser packages write it (see `vite-config.ts`)
    ...((compilerExtension || signals) && { xaendar: { compilerExtension, signals } })
  };

  mkdirSync(options.outDir, { recursive: true });

  const packageJsonPath = resolve(options.outDir, 'package.json');
  writeFileSync(packageJsonPath, JSON.stringify(distPkg, null, 2), 'utf-8');
}

/**
 * Builds a Xaendar library of components and directives with the build of the libraries of the CLI, run from its
 * sources as the documentation site runs it: a workspace of its own, created for the build and deleted afterwards,
 * declares the library, with the secondary entries of the `xaendar` field of its `package.json`, built in it with its
 * manifest, its declarations and its `package.json`, then moved to `dist/@xaendar/<name>`.
 *
 * The workspace is inside the repository, so that Babel finds the plugin of the decorators in its `node_modules`.
 *
 * @param projectPath - The folder of the library.
 * @param pkg - The `package.json` of the library.
 * @returns A promise resolving once the library is built.
 * @throws If the build of the CLI fails.
 */
async function buildLibraryProject(projectPath: string, pkg: XaendarPackageJson): Promise<void> {
  const repositoryRoot = resolve(projectsPath, '..');
  const folder = basename(projectPath);
  const workspace = resolve(repositoryRoot, 'dist', `.xaendar-library-${folder}`);
  // The build empties the outDir of a library, so it refuses one outside the workspace: the package is built in the
  // workspace, then moved to dist/@xaendar/<name>
  const builtDir = resolve(workspace, 'package');
  const outDir = resolve(repositoryRoot, 'dist/@xaendar', folder);
  const library = pkg.xaendar?.entries ? { root: projectPath, outDir: builtDir, entries: pkg.xaendar.entries } : { root: projectPath, outDir: builtDir };
  const config = { libs: { [pkg.name!]: library } };
  mkdirSync(workspace, { recursive: true });
  writeFileSync(resolve(workspace, 'xaendar.json'), JSON.stringify(config, null, 2), 'utf-8');
  try {
    await runCliBuild(repositoryRoot, workspace, '--libs');
    // Retried a few times while a file of the folder is still held (EBUSY, EPERM on Windows: an editor, an antivirus)
    rmSync(outDir, { recursive: true, force: true, maxRetries: 3 });
    mkdirSync(dirname(outDir), { recursive: true });
    renameSync(builtDir, outDir);
  } finally {
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Runs `xd build` from the sources of the CLI, with the `paths` of the repository.
 *
 * @param repositoryRoot - The root of the repository.
 * @param project - The folder of an application or of a workspace.
 * @param options - The options of the command: `--libs` for a workspace holding no application.
 * @returns A promise resolving once the build ends.
 * @throws If the build exits with an error.
 */
function runCliBuild(repositoryRoot: string, project: string, ...options: string[]): Promise<void> {
  const tsx = createRequire(import.meta.url).resolve('tsx/cli');
  const args = [tsx, '--tsconfig', resolve(repositoryRoot, 'tsconfig.json'), resolve(repositoryRoot, 'packages/cli/src/index.ts'), 'build', ...options];
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, args, { cwd: project, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolvePromise() : reject(new Error(`xd build exited with code ${code}`)));
  });
}

async function buildExtension(projectName: string, projectPath: string, pkg: XaendarPackageJson): Promise<void> {
  return buildExtensionProject({
    projectName,
    projectPath,
    pkg,
    tsconfigPath: resolve(projectsPath, '../tsconfig.json'),
    watch: false,
  });
}

// A name given builds that package alone, in this process; without one, every package is built
const [projectName] = process.argv.slice(2);
if (projectName) {
  buildProject(projectName).catch(err => {
    console.error(`❌ @xaendar/${projectName} fallito:`, err.message);
    process.exitCode = 1;
  });
} else {
  buildProjects();
}
