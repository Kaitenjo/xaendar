import { type ComponentOrDirectiveMetadata, type ExtensionRegistry, findPackageRoot, type LibraryManifest, type LibraryManifestDeclaration, LIBRARY_FORMAT, listTypeReferences, readPackageJson, toLibraryDeclaration } from '@xaendar/compiler';
import { getComponentParts } from '@xaendar/language-core';
import { posix } from 'node:path';
import { type Program, resolveModuleName, sys } from 'typescript';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { CUSTOM_ELEMENTS_MANIFEST } from '../library-custom-elements/library-custom-elements.utils';
import { collectLibraryElements, ELEMENTS_MODULE, hasLibraryComponents, JSX_DECLARATIONS, VUE_DECLARATIONS } from '../library-element-types/library-element-types.utils';

/**
 * The fields of the `package.json` of a library left out of its package: the ones serving its development only, and the
 * ones naming files of its sources, which the package lays out otherwise (its `exports` and `types` lead to its files):
 * `files: ["dist"]` kept, `npm publish` of the package packed none of its modules.
 */
const LEFT_OUT_FIELDS: ReadonlySet<string> = new Set(['scripts', 'devDependencies', 'files', 'main', 'module', 'browser', 'typings', 'unpkg', 'jsdelivr']);

/**
 * The extensions a module referenced by a type of a binding of a library may have, without them in the type: a source
 * file, or a declaration file written by hand.
 */
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.d.ts', '.d.mts', '.d.cts'];

/**
 * The declaration files: the ones of a package, or of a library of the workspace the library depends on.
 */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * Writes the manifest of a library (see `LibraryManifest`): what its package exports, by path, and the components and
 * directives it exports, with the parts the templates of the components expose (see `getComponentParts`), the types of
 * their bindings referencing the modules of the library relative to the root of the package, as the applications read
 * them through its declarations, also the ones the sources reach through an alias of the `paths` of `tsconfig.json` or
 * by the name of the library (see {@link resolveTypeModule}).
 *
 * @param packageJson - The `package.json` of the library.
 * @param analysis - What the build reads of the sources of the library (see `analyzeLibrary`).
 * @param program - The program of the library.
 * @param library - The library.
 * @param xaendarVersion - The version of Xaendar compiling the library.
 * @param registry - The compiler extensions of the library, which the templates of its components may use: the parts of the
 *   elements inside their blocks are read too.
 * @returns The manifest.
 * @throws If a type of a binding reads a name from a file outside of the library, or from a module of the library that
 *   does not export it, since the declarations of the package would not hold it.
 */
export function createLibraryManifest(packageJson: LibraryPackageJson, analysis: LibraryAnalysis, program: Program, library: WorkspaceLibrary, xaendarVersion: string, registry?: ExtensionRegistry): LibraryManifest {
  const errors = new Array<string>();
  const declarations: Record<string, LibraryManifestDeclaration> = {};
  for (const [key, metadata] of analysis.declarations) {
    checkTypeReferences(key, metadata, program, analysis.base, errors);
    const name = key.slice(0, key.indexOf('#'));
    declarations[key] = toLibraryDeclaration(metadata, `./${name}`, `./${name}.d.ts`, module => toPackageModule(resolveTypeModule(module, program, analysis.base), analysis.base), getComponentParts(metadata, sys.readFile, registry));
  }

  if (errors.length) {
    throw new XaendarPluginError(errors.join('\n'));
  }

  return {
    schemaVersion: LIBRARY_FORMAT,
    name: library.name,
    version: packageJson.version ?? '0.0.0',
    xaendar: xaendarVersion,
    ssr: library.ssr,
    exports: analysis.exports,
    declarations,
    selectors: analysis.selectors
  };
}

/**
 * Gives the range of the peer dependency of the package of a library on `@xaendar/core` or `@xaendar/ssr`: the version
 * compiling the library, exact when the library declares that very version (a library pinning core, as the ones of
 * Xaendar do, released with it), else from that version on, so that a library declaring an older range still requires
 * the runtime it was compiled for.
 *
 * @param declared - The range the `package.json` of the library declares, if any.
 * @param xaendarVersion - The version of Xaendar compiling the library.
 * @returns The range of the peer dependency.
 */
function toRuntimePeer(declared: string | undefined, xaendarVersion: string): string {
  return declared === xaendarVersion ? xaendarVersion : `^${xaendarVersion}`;
}

/**
 * Writes the `package.json` of the package of a library: the fields of the one of the library but the ones of its
 * development and the ones naming its source files, an ES module whose `exports` lead its entry (`.`), its secondary
 * entries and the module of each exported component and directive
 * to their JavaScript, with their declarations (`types`) and, when the library renders on the server, their code for the
 * server (`xaendar-server`); the modules defining a component or a directive, and the chunks they share, as side
 * effects; `@xaendar/core` among the peer dependencies at the version compiling it (and `@xaendar/ssr`, optional, for
 * the server; see {@link toRuntimePeer}), with every other package of Xaendar the package imports that its
 * dependencies do not declare (the packages of Xaendar are released together), and its manifest, with the
 * signals the library declares (`xaendar.signals`).
 *
 * @param packageJson - The `package.json` of the library.
 * @param analysis - What the build reads of the sources of the library (see `analyzeLibrary`).
 * @param ssr - Whether the library renders on the server.
 * @param xaendarVersion - The version of Xaendar compiling the library.
 * @param xaendarPackages - The packages of Xaendar the code and the declarations of the package import.
 * @returns The content of the `package.json` of the package.
 */
export function createLibraryPackageJson(packageJson: LibraryPackageJson, analysis: LibraryAnalysis, ssr: boolean, xaendarVersion: string, xaendarPackages: ReadonlySet<string>): LibraryPackageJson {
  const result: LibraryPackageJson = {};
  const fields = Object.keys(packageJson);
  for (let i = 0; i < fields.length; i++) {
    if (!LEFT_OUT_FIELDS.has(fields[i])) {
      result[fields[i]] = packageJson[fields[i]];
    }
  }

  result.type = 'module';
  result.types = `./${analysis.entry}.d.ts`;
  result.exports = createExports(analysis, ssr);
  result.sideEffects = createSideEffects(analysis, ssr, packageJson.sideEffects !== false);
  const peerDependencies = Object.assign({}, packageJson.peerDependencies, { '@xaendar/core': toRuntimePeer(packageJson.peerDependencies?.['@xaendar/core'], xaendarVersion) });
  if (ssr) {
    peerDependencies['@xaendar/ssr'] = toRuntimePeer(packageJson.peerDependencies?.['@xaendar/ssr'], xaendarVersion);
    result.peerDependenciesMeta = Object.assign({}, packageJson.peerDependenciesMeta, { '@xaendar/ssr': { optional: true } });
  }

  const declared = Object.assign({ [packageJson.name!]: '' }, packageJson.dependencies, packageJson.optionalDependencies, peerDependencies);
  const imported = Array.from(xaendarPackages).sort();
  for (let i = 0; i < imported.length; i++) {
    if (!Object.hasOwn(declared, imported[i])) {
      peerDependencies[imported[i]] = `^${xaendarVersion}`;
    }
  }

  result.peerDependencies = peerDependencies;
  // The field the tools reading a Custom Elements Manifest look for
  if (collectLibraryElements(analysis)?.length) {
    result.customElements = `./${CUSTOM_ELEMENTS_MANIFEST}`;
  }

  // The signals the library declares are read by the compiler of the applications too
  const signals = packageJson.xaendar?.signals;
  result.xaendar = Object.assign({ manifest: './xaendar-manifest.json' }, signals && { signals });
  return result;
}

/**
 * Checks the names the types of the bindings of a component or of a directive read from the files of the library: each
 * one must be exported by its module, as the applications read it through the declarations of the package, and no type
 * can read a file outside of the library.
 *
 * @param key - The key of the declaration of the component or of the directive.
 * @param metadata - Its metadata.
 * @param program - The program of the library.
 * @param base - The folder of the entry of the library.
 * @param errors - The errors, filled.
 */
function checkTypeReferences(key: string, metadata: ComponentOrDirectiveMetadata, program: Program, base: string, errors: string[]): void {
  const types = new Array<string>();
  for (const property of metadata.properties.values()) {
    types.push(property.type);
  }

  for (const event of metadata.events.values()) {
    types.push(event.type);
  }

  for (let i = 0; i < types.length; i++) {
    const references = listTypeReferences(types[i]);
    if (references?.length) {
      for (let j = 0; j < references.length; j++) {
        const { name } = references[j];
        const module = resolveTypeModule(references[j].module, program, base);
        if (module.startsWith(`${base}/`) ? !isExportedBy(program, module, name) : isFilePath(module)) {
          errors.push(`${key}: the type of one of its bindings reads ${name} from ${module}, which a module of the library must export for the applications to read it.`);
        }
      }
    }
  }
}

/**
 * Tells whether a module of a library exports a name.
 *
 * @param program - The program of the library.
 * @param module - The path of the module, without extension.
 * @param name - The name.
 * @returns `true` when it does.
 */
function isExportedBy(program: Program, module: string, name: string): boolean {
  const sourceFile = SOURCE_EXTENSIONS.map(extension => program.getSourceFile(`${module}${extension}`)).find(file => file !== undefined);
  const checker = program.getTypeChecker();
  const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
  return !!moduleSymbol && checker.getExportsOfModule(moduleSymbol).some(symbol => symbol.name === name);
}

/**
 * Tells whether a module a type references is a file, by its absolute path, rather than a package.
 *
 * @param module - The module.
 * @returns `true` for an absolute path.
 */
function isFilePath(module: string): boolean {
  return posix.isAbsolute(module) || /^[A-Za-z]:\//.test(module);
}

/**
 * Resolves a module a type of a binding references. The compiler keeps the specifiers that are not relative: an alias of
 * the `paths` of `tsconfig.json`, or the name of the library itself, leading to a file of the library, or to a source file
 * outside of it, becomes the absolute path of that file, which the manifest writes relative to the package (or rejects,
 * outside of the library), as the applications have neither; a package, or the declarations of a library of the workspace
 * the library depends on, keeps its name. It gives the path of a component or of a directive read from another compiled
 * library, whose bindings a host directive or a base class brings here: it becomes the path its package exports it from.
 *
 * @param module - The module, as the type references it.
 * @param program - The program of the library.
 * @param base - The folder of the entry of the library, which the names are resolved from.
 * @returns The absolute path of the file, without extension, or the module as it is.
 */
function resolveTypeModule(module: string, program: Program, base: string): string {
  if (isFilePath(module)) {
    // The compiler names a .mts file by the extension of its JavaScript, which TypeScript needs, unlike the package
    const path = module.replace(/\.[cm]js$/, '');
    return path.startsWith(`${base}/`) ? path : toLibraryExport(path);
  }

  const { resolvedModule } = resolveModuleName(module, `${base}/index.ts`, program.getCompilerOptions(), sys);
  const fileName = resolvedModule && !resolvedModule.isExternalLibraryImport ? toPosixPath(resolvedModule.resolvedFileName) : undefined;
  return fileName && (fileName.startsWith(`${base}/`) || !DECLARATION_FILE.test(fileName)) ? fileName.replace(/(?:\.d)?\.[cm]?tsx?$/, '') : module;
}

/**
 * Names a module of another compiled library as its package exports it: its manifest names the module of each component
 * and of each directive by its path, which its `exports` hold.
 *
 * @param module - The absolute path of the module, without extension.
 * @returns The specifier of the module (`@acme/kit/tip/tip.directive`), the path when the file is of no compiled library.
 */
function toLibraryExport(module: string): string {
  const root = findPackageRoot(posix.dirname(module));
  if (root === undefined) {
    return module;
  }

  const { name, xaendar } = readPackageJson(root);
  return xaendar?.manifest ? `${name}${module.slice(root.length)}` : module;
}

/**
 * Writes a module of the library a type references relative to the root of its package, where the package keeps the
 * paths of the modules relative to the folder of the entry; any other module as it is.
 *
 * @param module - The module, an absolute path for a file.
 * @param base - The folder of the entry of the library.
 * @returns The module, relative to the root of the package when it is a file of the library.
 */
function toPackageModule(module: string, base: string): string {
  return module.startsWith(`${base}/`) ? `./${module.slice(base.length + 1)}` : module;
}

/**
 * Writes the `exports` of the package of a library: its entry, its secondary entries, leading to their modules
 * (`./testing` to `./testing/index.js`), and the module of each exported component and directive, with `./elements`,
 * the module defining its elements, `./jsx` and `./vue` when it has some to type (not for customized built-in elements),
 * and its manifests.
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param ssr - Whether the library renders on the server.
 * @returns The `exports`.
 */
function createExports(analysis: LibraryAnalysis, ssr: boolean): Record<string, unknown> {
  const exports: Record<string, unknown> = { '.': toConditions(analysis.entry, ssr) };
  const paths = Object.keys(analysis.exports);
  for (let i = 0; i < paths.length; i++) {
    if (paths[i] !== '.') {
      exports[paths[i]] = toConditions(analysis.secondaryEntries[paths[i]]?.name ?? paths[i].slice(2), ssr);
    }
  }

  if (hasLibraryComponents(analysis)) {
    exports['./elements'] = toConditions(ELEMENTS_MODULE, ssr);
  }

  // The declarations typing the elements in JSX and in Vue, which an application imports when it writes their tags there
  if (collectLibraryElements(analysis)?.length) {
    exports['./jsx'] = { types: `./${JSX_DECLARATIONS}` };
    exports['./vue'] = { types: `./${VUE_DECLARATIONS}` };
    exports[`./${CUSTOM_ELEMENTS_MANIFEST}`] = `./${CUSTOM_ELEMENTS_MANIFEST}`;
  }

  exports['./package.json'] = './package.json';
  exports['./xaendar-manifest.json'] = './xaendar-manifest.json';
  return exports;
}

/**
 * Writes the conditions of a path of the `exports` of the package of a library: the declarations first, then the code
 * of the server, then the one of the browser.
 *
 * @param name - The name of the module in the build.
 * @param ssr - Whether the library renders on the server.
 * @returns The conditions.
 */
function toConditions(name: string, ssr: boolean): Record<string, string> {
  const conditions: Record<string, string> = { types: `./${name}.d.ts` };
  if (ssr) {
    conditions['xaendar-server'] = `./server/${name}.js`;
  }

  conditions.default = `./${name}.js`;
  return conditions;
}

/**
 * Lists the files of the package of a library that have side effects: the modules defining a component or a directive
 * when they are evaluated, the one importing them all (see {@link ELEMENTS_MODULE}), the other modules the entries export
 * from and the chunks, which one of them may import for their own side effects alone, and the entry and each secondary
 * entry when it runs code of its own (see `LibraryAnalysis.entrySideEffects` and `LibrarySecondaryEntry.sideEffects`),
 * unless the library declares none: left out, the bundler of an application drops that code, which the sources of a
 * library declaring no `sideEffects` keep.
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param ssr - Whether the library renders on the server.
 * @param declared - Whether the library may have side effects: `false` when its `sideEffects` is `false`.
 * @returns The files, relative to the root of the package.
 */
function createSideEffects(analysis: LibraryAnalysis, ssr: boolean, declared: boolean): string[] {
  // A secondary entry may be the entry or the module of a component: listed once
  const names = new Set<string>();
  if (declared) {
    if (analysis.entrySideEffects) {
      names.add(analysis.entry);
    }

    for (const { name, sideEffects } of Object.values(analysis.secondaryEntries)) {
      if (sideEffects) {
        names.add(name);
      }
    }

  }

  for (const name of analysis.modules.values()) {
    names.add(name);
  }

  for (let i = 0; i < analysis.reExports.length; i++) {
    names.add(analysis.reExports[i]);
  }

  if (hasLibraryComponents(analysis)) {
    names.add(ELEMENTS_MODULE);
  }

  const files = new Array<string>();
  for (const name of names) {
    files.push(`./${name}.js`);
    if (ssr) {
      files.push(`./server/${name}.js`);
    }
  }

  files.push('./chunks/*.js');
  if (ssr) {
    files.push('./server/chunks/*.js');
  }

  return files;
}

/**
 * Finds the packages the declarations of a library import that its package does not require: a type-only import leaves
 * no code, so nothing else of the build meets them, and TypeScript reads `any` or fails in an application that has not
 * installed them. The types a package is published with apart count for it (`@types/react` for `react`).
 *
 * @param packages - The packages the declarations import (see `emitLibraryDeclarations`).
 * @param packageJson - The `package.json` of the library.
 * @returns Their names, sorted.
 */
export function findUndeclaredTypePackages(packages: ReadonlySet<string>, packageJson: LibraryPackageJson): string[] {
  const declared = Object.assign({ [packageJson.name!]: '' }, packageJson.dependencies, packageJson.optionalDependencies, packageJson.peerDependencies);
  return Array.from(packages).filter(name => !Object.hasOwn(declared, name) && !Object.hasOwn(declared, toTypesPackage(name))).sort();
}

/**
 * Writes the name of the package DefinitelyTyped publishes the types of another one with.
 *
 * @param name - The name of the package (`@acme/icons`).
 * @returns The name of the one of its types (`@types/acme__icons`).
 */
function toTypesPackage(name: string): string {
  return `@types/${name.replace(/^@/, '').replace('/', '__')}`;
}
