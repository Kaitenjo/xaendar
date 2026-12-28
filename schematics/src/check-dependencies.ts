import { parse } from '@babel/parser';
import depcheck from 'depcheck';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { join, resolve } from 'node:path';
import type { PackageJson } from 'type-fest';
import type { XaendarPackageJson } from './types/xaendar-package-json.type.ts';

/**
 * Default options passed to `depcheck` for every scanned package.
 *
 * - `ignoreDirs` – directories that are not analysed (assets, stories, tests, etc.).
 * - `ignoreMatches` – package names that are always considered used even if not detected.
 * - `ignorePatterns` – file glob patterns excluded from the scan.
 * - `detectors` – only `require()` calls and ES `import` declarations are considered.
 */
const deepCheckOptions = {
  ignoreDirs: [
    'resources',
    'cultures',
    'stories',
    'testing'
  ],
  ignoreMatches: [
    // Imported by the module build-tools writes for the pages of the dev server, by no file of it
    '@xaendar/devtools',
    // Given to Storybook by path, and the module the package serves to its own preview
    '@storybook/builder-vite',
    'virtual:*',
    'json-schema',
    'vscode'
  ],
  ignorePatterns: [
    '*.json',
    '*.spec.ts',
    '*.js',
    '*.scss',
    '*.html',
    'vite.config.ts',
    // The launcher of the CLI from its sources (bin/xd.mjs), which is not published: only the folder at the root of a
    // package, the patterns reading as the lines of a .gitignore
    '/bin'
  ],
  detectors: [
    depcheck.detector.requireCallExpression,
    depcheck.detector.importDeclaration,
    depcheck.detector.importCallExpression
  ]
};

/**
 * A detector of `depcheck` as `depcheck` calls it: with the declared dependencies too, which its types leave out and
 * the detector of the imports reads for an `import type` (`@types/<name>` when declared). A detector throwing counts as
 * detecting nothing, so a wrapper must hand them on.
 */
type DetectorWithDependencies = (node: Parameters<depcheck.Detector>[0], deps: string[]) => ReturnType<depcheck.Detector>;

/**
 * Reduces the specifier of a module to the name of its package: `@scope/name`, or the first segment of a name without
 * scope (`@xaendar/core/testing` gives `@xaendar/core`, `typescript/lib/tsserverlibrary` gives `typescript`).
 *
 * @param specifier - The specifier of the module.
 * @returns The name of its package.
 */
function toPackageName(specifier: string): string {
  return specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
}

/**
 * Names the package of the types of another one on DefinitelyTyped, as `depcheck` does: `@types/node` for a module of
 * Node, `@types/<scope>__<name>` for a package with a scope, `@types/<name>` otherwise.
 *
 * @param name - The name of the package.
 * @returns The name of the package of its types.
 */
function toTypesPackageName(name: string): string {
  return `@types/${isBuiltin(name) ? 'node' : name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`;
}

/**
 * Creates the options of `depcheck` for a package, whose detectors record in `imported` the packages its files import
 * themselves: `depcheck` also counts as used the peers of every package a file imports (`vite` declares `tsx` as an
 * optional one), so a dependency only another one could need would never be found unused. A file importing a package
 * also uses the package of its types, as `depcheck` counts for a TypeScript file (`@types/foo` for `foo`).
 *
 * A Xaendar library (`xaendar.library`) is parsed with the decorators of the standard, `accessor` included, which the
 * TypeScript parser of `depcheck` (`decorators-legacy`) rejects.
 *
 * @param library - Whether the package is a Xaendar library.
 * @param imported - The set receiving the names of the packages the files import.
 * @returns The options.
 */
function createCheckOptions(library: boolean, imported: Set<string>): depcheck.Options {
  const detectors = (deepCheckOptions.detectors as DetectorWithDependencies[]).map<DetectorWithDependencies>(detector => (node, deps) => {
    const names = detector(node, deps);
    for (const name of typeof names === 'string' ? [names] : names) {
      const packageName = toPackageName(name);
      imported.add(packageName).add(toTypesPackageName(packageName));
    }

    return names;
  });

  return Object.assign({}, deepCheckOptions, { detectors: detectors as depcheck.Detector[] }, library ? { parsers: { '**/*.ts': parseDecoratedTypescript } } : {});
}

/**
 * Parses a TypeScript file written with the decorators of the standard, auto-accessors included.
 *
 * @param fileName - The path of the file.
 * @returns The syntax tree.
 */
function parseDecoratedTypescript(fileName: string): ReturnType<typeof parse> {
  return parse(readFileSync(fileName, 'utf-8'), { sourceType: 'module', plugins: ['typescript', 'decorators', 'decoratorAutoAccessors'] });
}

/**
 * Entry point. Iterates over every package in `../packages`, runs `depcheck`
 * on each one, and validates the following rules:
 *
 * 1. **No invalid files** – files that depcheck could not parse are reported.
 * 2. **No unused  dependencies** – every entry in `dependencies` must
 *    be imported at least once by the source code itself (not as a peer of a package it imports).
 * 3. **No self-dependency** – a package must not import itself, either in the
 *    source code or in its own `dependencies`.
 * 4. **No missing  dependencies** – every import that is not already
 *    declared must be added to `dependencies`, with the version taken from
 *    the root `package.json` (or the package's own version for `@xaendar` deps).
 *
 * The dependencies are corrected in the `package.json` of the package. With `--check` nothing is written: a package
 * whose dependencies would change is a violation too, as in the CI, whose corrections would be lost.
 *
 * Exits with code `1` if any violation is found, `0` otherwise.
 *
 * @returns
 */
async function checkDependencies(): Promise<void> {
  const check = process.argv.includes('--check');
  let hasError = false;
  const projectPaths = getProjectPaths();
  const mainPackageJsonDependencies = getMainPackageJsonDependencies();

  for (let i = 0; i < projectPaths.length; i++) {
    const projectPath = projectPaths[i];
    const packageJson = getPackageJson(projectPath);
    const imported = new Set<string>();
    const depCheckResult = await depcheck(projectPath, createCheckOptions((packageJson as XaendarPackageJson).xaendar?.library === true, imported));

    // Rule 1 – invalid files
    const realAllInvalidFiles = Object.keys(depCheckResult.invalidFiles);
    if (realAllInvalidFiles.length) {
      console.log('Package', packageJson.name, 'invalid files!');
      console.log(depCheckResult.invalidFiles);
      hasError = true;
    }

    // Rule 2 – self-dependency in source code
    if (imported.has(packageJson.name!)) {
      console.log('Package', packageJson.name, 'has a self dep, remove it');
      hasError = true;
    }

    if (hasError) {
      console.error('Error on dependencies check!!!');
      process.exit(1);
    }

    // Rule 3 – unused dependencies: the ones no file imports itself
    const dependenciesNames = packageJson.dependencies ? Object.keys(packageJson.dependencies) : undefined;
    if (dependenciesNames?.length) {
      dependenciesNames
        .filter(depName => !imported.has(depName) && !deepCheckOptions.ignoreMatches.includes(depName))
        .forEach(depName => {
          console.log(`Package ${packageJson.name} import unused library ${depName}\nIt will be removed automatically`);
          delete packageJson.dependencies![depName]
        });
    }

    // Rule 4 – missing dependencies
    const missingDepsNames = Object.keys(depCheckResult.missing);
    if (missingDepsNames.length) {
      missingDepsNames.forEach(depName => {
        const version = depName.includes('@xaendar') ? mainPackageJsonDependencies.self : mainPackageJsonDependencies[depName];

        /*
          This branch checks if a package uses a dependency not declared in the root `package.json`. 
          This should never happen, but check just in case, to avoid adding undeclared dependencies by mistake.
        */
        if (!version) {
          console.error(`Package ${packageJson.name} is missing dependency ${depName}, but it was not found in the root package.json. Please add it manually.`);
          process.exit(1);
        }

        console.log(`Package ${packageJson.name} is missing dependency ${depName}@${version}\nIt will be added automatically`);

        /*
          If the missing dependency is the first dependency of the package, the dependencies field might be undefined, 
          so we need to initialize it before adding the new dependency.
        */
        packageJson.dependencies ??= {};
        packageJson.dependencies![depName] = version
      });
    }

    // Rule 5 - Update depedencies if main package.json has a different version for an already declared dependency
    const dependencies = packageJson.dependencies;
    const dependenciesEntries = dependencies ? Object.entries(dependencies) : undefined;
    if (dependenciesEntries?.length) {
      dependenciesEntries.forEach(([depName, depVersion]) => {
        const mainVersion = depName.includes('@xaendar') ? mainPackageJsonDependencies.self : mainPackageJsonDependencies[depName];

        /*
          This branch checks if a package uses a dependency not declared in the root `package.json`. 
          This should never happen, but check just in case, to avoid adding undeclared dependencies by mistake.
        */
        if (!mainVersion) {
          console.error(`Dependency ${depName} declared in ${packageJson.name} package.json is not declared in the root package.json`);
          process.exit(1);
        }

        if (mainVersion !== depVersion) {
          console.log(`Package ${packageJson.name} has a different version for dependency ${depName} (${depVersion}) than the root package.json (${mainVersion})\nIt will be updated automatically`);
          dependencies![depName] = mainVersion;
        }
      });
    }

    const path = `${projectPath}/package.json`;
    const text = JSON.stringify(packageJson, null, 2);
    if (!check) {
      writeFileSync(path, text);
    } else if (text !== JSON.stringify(getPackageJson(projectPath), null, 2)) {
      console.error(`Package ${packageJson.name} needs these changes: npm run check:dependencies makes them`);
      process.exitCode = 1;
    }
  }
}

/**
 * Returns the absolute paths of all packages inside `../packages`.
 *
 * @returns An array of absolute directory paths, one per package.
 *
 * @example
 * getProjectPaths();
 * // ['/repo/packages/core', '/repo/packages/ui', ...]
 */
function getProjectPaths(): string[] {
  const packagesDir = resolve('..', 'packages');
  return readdirSync(packagesDir).map(project => join(packagesDir, project));
}

/**
 * Reads and parses the `package.json` of the given project.
 *
 * Pass an empty string to read the root `package.json`
 * (i.e. the one located at the current working directory).
 *
 * @param projectPath - Absolute or relative path to the project folder.
 * @returns The parsed contents of the `package.json` file.
 *
 * @throws If the file does not exist or contains invalid JSON.
 *
 * @example
 * getPackageJson('/repo/packages/core');
 * // { name: '@xaendar/core', version: '1.2.0', Dependencies: { ... } }
 *
 * getPackageJson(''); // reads the root package.json
 */
function getPackageJson(projectPath: string): PackageJson {
  const packageJsonPath = join(projectPath, 'package.json');
  return JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
}

function getMainPackageJsonDependencies(): Partial<Record<string, string>> & { self: string } {
  const mainPackageJsonPath = resolve('..', 'package.json');
  const mainPackageJson: PackageJson = JSON.parse(readFileSync(mainPackageJsonPath, 'utf-8'));

  return Object.assign({}, mainPackageJson.dependencies, mainPackageJson.devDependencies, { self: mainPackageJson.version! });
}

checkDependencies();