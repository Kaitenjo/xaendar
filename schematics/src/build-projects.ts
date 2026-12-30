import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, resolve } from 'node:path';
import { build as tsupBuild } from 'tsup';
import { TsConfigJson } from 'type-fest';
import { build as viteBuild } from 'vite';
import { buildExtensionProject } from './lib/build-extension.js';
import { referenceDisposable } from './lib/disposable-reference.js';
import { assertPackageMetadata, completePublishedPackage } from './lib/published-package.js';
import { sharesTypescript, shareTypescript, writeTypescriptEntry } from './lib/shared-typescript.js';
import { XaendarPackageJson } from './types/xaendar-package-json.type.js';

const projectsPath = '../packages';

/**
 * Reads and parses the `package.json` of a given package folder.
 */
function getPackageJson(projectName: string): XaendarPackageJson {
  return JSON.parse(readFileSync(resolve(projectsPath, projectName, 'package.json'), { encoding: 'utf-8' }));
}

/**
 * Scans the `../packages` directory and builds a map associating each project
 * with its `@xaendar`-scoped dependencies.
 *
 * @returns A map of `projectName → { "@xaendar/pkg": "version" }`.
 */
function mapProjectsDependencies(): Map<string, Record<string, string>> {
  return new Map(
    readdirSync(projectsPath)
      .reduce<[string, Record<string, string>][]>((acc, folder) => {
        try {
          const pkg = getPackageJson(folder);
          // A peer such as @xaendar/core of a library is built first too: the library reads its declarations
          const dependencies = Object.assign({}, pkg.dependencies, pkg.peerDependencies);

          const xaendarDependencies = Object.entries(dependencies)
            .filter(([name]) => name.includes('@xaendar'))
            .reduce<Record<string, string>>((deps, [name, version]) => {
              deps[name] = version!;
              return deps;
            }, {});

          acc.push([folder, xaendarDependencies]);
          return acc;
        } catch {
          console.warn(`Error while reading package.json for project ${folder}`);
          process.exit(1);
        }
      }, [])
  );
}

/**
 * Starts the build for all projects with no pending `@xaendar` dependencies.
 */
function buildProjects(projects: Map<string, Record<string, string>>): void {
  Array.from(projects.entries())
    .filter(([, deps]) => Object.keys(deps).length === 0)
    .forEach(([name]) => buildProject(name));
}

/**
 * Builds a single package using Vite (browser) or tsup (node), based on the
 * `xaendar.target` field in its `package.json`.
 *
 * After a successful build, any dependent project that was waiting on this one
 * has the dependency removed; if the dependent has no more pending deps, its
 * build is triggered immediately.
 *
 * @param projectName - The folder name of the project (e.g. `"compiler"`).
 */
function buildProject(projectName: string): void {
  const projectPath = resolve(projectsPath, projectName);
  const pkg = getPackageJson(projectName);
  try {
    assertPackageMetadata(projectName, pkg);
  } catch (err) {
    console.error(`❌ @xaendar/${projectName} fallito:`, (err as Error).message);
    process.exitCode = 1;
    return;
  }

  // Skip packages that are not meant to be built independently
  if (pkg.xaendar?.build === false) {
    console.log(`⏭️  Skip: @xaendar/${projectName} (bundled by consumer)`);
    markComplete(projectName);
    return;
  }

  const target = pkg.xaendar?.target ?? 'browser';

  console.log(`\n▶ Build [${pkg.xaendar?.library ? 'library' : target}]: @xaendar/${projectName}`);

  const onSuccess = () => {
    // The extension declares its engine and its license itself, for the Marketplace
    if (target !== 'extension') {
      completePublishedPackage(projectName, pkg);
      referenceDisposable(resolve(projectsPath, '../dist/@xaendar', projectName));
    }

    console.log(`✅ @xaendar/${projectName} completato`);
    markComplete(projectName);
  };

  const onError = (err: Error) => {
    console.error(`❌ @xaendar/${projectName} fallito:`, err.message);
    // The process must end with an error, so that a script running it (such as `deploy`) does not go on
    process.exitCode = 1;
  };

  let buildPromise: Promise<void>;

  try {
    if (pkg.xaendar?.library) {
      buildLibraryProject(projectPath, pkg).then(onSuccess).catch(onError);
      return;
    }

    switch (target) {
      case 'browser':
        buildPromise = buildBrowser(projectPath, pkg.xaendar?.panel);
        break;
      case 'node':
        buildPromise = buildNode(projectName, projectPath, pkg);
        break;
      case 'extension':
        buildPromise = buildExtension(projectName, projectPath, pkg);
        break;
    }

    buildPromise.then(onSuccess).catch(onError);
  } catch (err) {
    onError(err as Error);
  }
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

/**
 * Marks a project as complete and triggers dependents whose deps are now satisfied.
 */
function markComplete(projectName: string): void {
  projects.delete(projectName);

  Array.from(projects.entries()).forEach(([dependentName, deps]) => {
    if (`@xaendar/${projectName}` in deps) {
      delete deps[`@xaendar/${projectName}`];
      if (Object.keys(deps).length === 0) {
        buildProject(dependentName);
      }
    }
  });
}

/**
 * Reports the projects left unbuilt once nothing is running any more, and ends the process with an error: their
 * `@xaendar/*` dependencies never completed, as a dependency failing, a cycle, or a name no folder of `packages`
 * holds. Without it the process ended with `0` and `deploy` published the others, pinned to versions never published.
 */
function reportUnbuiltProjects(): void {
  if (projects.size === 0) {
    return;
  }

  projects.forEach((deps, name) => {
    console.error(`❌ @xaendar/${name} not built: waiting for ${Object.keys(deps).join(', ')}`);
  });
  process.exitCode = 1;
}

const projects = mapProjectsDependencies();
process.once('beforeExit', reportUnbuiltProjects);
buildProjects(projects);
