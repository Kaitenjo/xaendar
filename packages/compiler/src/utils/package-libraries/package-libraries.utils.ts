import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import Module from 'node:module';
import { dirname, posix } from 'node:path';
import { LIBRARY_FORMAT } from '../../costants/library-format.constant';
import type { CompilerExtensionEntry } from '../../types/compiler-extension-entry.type';
import type { ExtensionSignalExports } from '../../extension/types/extension-signal-exports.type';
import { assertSignalExports } from '../../extension/utils/signal-exports/signal-exports.utils';
import type { ComponentContentTemplateMetadata } from '../../types/component-content-template-metadata.type';
import type { LibraryComponentMetadata } from '../../types/library-component-metadata.type';
import type { LibraryDirectiveMetadata } from '../../types/library-directive-metadata.type';
import { findForbiddenNameChar, IDENTIFIER } from '../../lexer/utils/chars/chars.utils';
import { isValidIdentifier } from '../../parser/utils/identifier/identifier.utils';
import type { LibraryManifest } from '../../types/library-manifest/library-manifest.type';
import type { PackageJson } from '../../types/package-json.type';
import type { PackageLibrary } from '../../types/package-library.type';
import { toLibraryMetadata } from '../library-manifest/library-manifest.utils';

/**
 * A name of JavaScript a member of a manifest has, a reserved word included: the accessor of an input, a content template,
 * a type parameter.
 */
const MEMBER_NAME = new RegExp(`^${IDENTIFIER}$`, 'u');

/**
 * The version of Xaendar compiling a library, whose numbers `parseVersion` reads.
 */
const VERSION = /^\d+\.\d+\.\d+(?:[-+]|$)/;

/**
 * Matches the name of a part a component exposes: no whitespace, comma nor colon, which `exportparts` could not
 * forward.
 */
const PART_NAME = /^[^\s,:]+$/;

/**
 * The kinds a content template of a manifest is read as.
 */
const CONTENT_TEMPLATE_KINDS: readonly string[] = ['optional', 'required', 'all'] satisfies ReadonlyArray<ComponentContentTemplateMetadata['kind']>;

/**
 * The declaration files, the only modules of a compiled library a template imports its components and directives from.
 */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * The packages read, by their root, with the time their `package.json` was modified at: a package is read again once
 * it is installed again, and once `xd build` writes a library of the workspace again.
 */
const packages = new Map<string, { readonly mtime: number, readonly library: PackageLibrary | undefined }>();

/**
 * What each package provides the compiler, by the root of the package, read from its `package.json`
 * like `packages` reads a library: again once it is modified.
 */
const extensionPackages = new Map<string, { readonly mtime: number, readonly extension: ExtensionPackage | undefined }>();

/**
 * What the `package.json` of a package providing something to the compiler tells of it: the path of the module of an
 * extension, as it is written (it is checked, and its modification time is read, only for one that is loaded, see
 * {@link toEntries}), the signals it declares, or both.
 */
type ExtensionPackage = Pick<CompilerExtensionEntry, 'name' | 'version'> & {
  readonly module: unknown;
  readonly signals: ExtensionSignalExports | undefined;
  readonly root: string;
  readonly mtimeMs: number;
  readonly packageJson: PackageJson;
};

/**
 * What the dependencies of a project provide the compiler (see {@link findCompilerExtensionEntries}).
 */
type DependencyExtensions = {
  /**
   * The modules of the extensions the project accepts, and the signals of any package.
   */
  readonly entries: CompilerExtensionEntry[];
  /**
   * The names of the packages providing an extension the project does not list.
   */
  readonly unlisted: string[];
};

/**
 * The `node:module` of a process yarn runs with Plug'n'Play: `findPnpApi` gives what knows the packages of the project a
 * path belongs to, `null` for a path out of any.
 */
type PnpModule = typeof Module & {
  readonly findPnpApi?: (path: string) => { readonly resolveToUnqualified: (name: string, issuer: string) => string | null } | null;
};

/**
 * Reads the component or the directive a declaration file of a compiled library exports under a name: the `exports` of
 * the package lead the file to one of its paths (`.`, `./card/card.xd.component`), and the manifest of the package
 * tells what that path exports.
 *
 * @param declarationFile - The absolute path of the declaration file, as the path of an `@import` resolves.
 * @param exportedName - The name of the export, `'default'` for the default one.
 * @returns The metadata, `undefined` when the file is not of a compiled library, or exports no component nor directive
 *   under that name.
 * @throws If the manifest of the package cannot be read (see {@link readLibrary}).
 */
export function readLibraryMetadata(declarationFile: string, exportedName: string): LibraryComponentMetadata | LibraryDirectiveMetadata | undefined {
  if (!DECLARATION_FILE.test(declarationFile)) {
    return undefined;
  }

  const library = findLibrary(declarationFile);
  const subpath = library?.subpaths.get(normalizeFileName(declarationFile));
  // Own properties only: a name of `Object.prototype` (`toString`) is no export
  const exported = library && subpath !== undefined && Object.hasOwn(library.manifest.exports, subpath) ? library.manifest.exports[subpath] : undefined;
  return exported && Object.hasOwn(exported, exportedName) ? getLibraryMetadata(library!, exported[exportedName]) : undefined;
}

/**
 * Reads a component or a directive of a compiled library from the declaration file declaring its class, as the
 * `hostDirectives` of a component lead to the class of a directive.
 *
 * @param declarationFile - The absolute path of the declaration file declaring the class.
 * @param className - The name of the class.
 * @returns The metadata, `undefined` when the file is not of a compiled library, or declares no component nor directive
 *   with that name.
 * @throws If the manifest of the package cannot be read (see {@link readLibrary}).
 */
export function readLibraryClass(declarationFile: string, className: string): LibraryComponentMetadata | LibraryDirectiveMetadata | undefined {
  const library = DECLARATION_FILE.test(declarationFile) ? findLibrary(declarationFile) : undefined;
  if (!library) {
    return undefined;
  }

  const types = `./${posix.relative(library.root, toPosixPath(declarationFile))}`;
  const { declarations } = library.manifest;
  const key = Object.keys(declarations).find(candidate => declarations[candidate].types === types && declarations[candidate].className === className);
  return key === undefined ? undefined : getLibraryMetadata(library, key);
}

/**
 * Finds the compiled library a file belongs to: the package of the nearest `package.json` above the file, when it points
 * to a manifest.
 *
 * @param fileName - The absolute path of the file.
 * @returns The library, `undefined` when the file belongs to no package, or to one that is not a compiled library.
 * @throws If the manifest of the package cannot be read (see {@link readLibrary}).
 */
export function findLibrary(fileName: string): PackageLibrary | undefined {
  const root = findPackageRoot(dirname(fileName));
  return root === undefined ? undefined : readLibrary(root);
}

/**
 * Reads the compiled library at the root of a package (see `xd build`): the `xaendar.manifest` of its `package.json`
 * leads to its manifest. A library is read once, and again when its `package.json` changes.
 *
 * @param root - The absolute path of the root of the package, with forward slashes.
 * @returns The library, `undefined` when the package is not a compiled library.
 * @throws If the manifest cannot be read or has a format this version of Xaendar does not read, or if the code of the
 *   library needs a later version of the `@xaendar/core` it imports: the same major version as the one compiling it,
 *   not an older one.
 */
export function readLibrary(root: string): PackageLibrary | undefined {
  const mtime = statSync(`${root}/package.json`).mtimeMs;
  const cached = packages.get(root);
  if (cached?.mtime === mtime) {
    return cached.library;
  }

  const library = loadLibrary(root, readPackageJson(root));
  packages.set(root, { mtime, library });
  return library;
}

/**
 * Finds the compiled libraries a project depends on, and the ones they depend on in turn, reading the `package.json` of
 * each dependency from the `node_modules` folders Node reads it from.
 *
 * @param projectDir - The folder of the project, holding its `package.json`.
 * @returns The libraries, `undefined` when the project depends on none.
 * @throws If the manifest of a library cannot be read (see {@link readLibrary}).
 */
export function findPackageLibraries(projectDir: string): PackageLibrary[] | undefined {
  const root = toPosixPath(projectDir);
  if (!existsSync(`${root}/package.json`)) {
    return undefined;
  }

  const libraries = new Array<PackageLibrary>();
  collectLibraries(root, readDependencyNames(readPackageJson(root), true), new Set(), libraries);
  return libraries.length ? libraries : undefined;
}

/**
 * Finds what a project gets from its dependencies for the compiler: the packages whose `package.json` declares the module of
 * an extension (`xaendar.compilerExtension`) or its signals (`xaendar.signals`), among the ones the project depends on and the
 * ones the packages it accepts depend on in turn, found from the `node_modules` folders Node reads them from, as {@link findPackageLibraries}
 * finds the libraries. A package is read once, and again when its `package.json` changes.
 *
 * N.B. The module of an extension runs with the rights of who builds the project, so the project says whose: the ones of
 * `@xaendar/*`, and the packages it lists. A package used in the browser alone would otherwise run code in the build from
 * the version whose `package.json` says so. Any other is told apart (`unlisted`), whatever path it declares: its
 * signals, which are data, are taken anyway, and its dependencies are not read, since one of them may be any package
 * installed under a name of `@xaendar` (`npm:`).
 *
 * @example
 * findCompilerExtensionEntries('/work/app', ['@acme/i18n']).entries; // [{ name: '@acme/i18n', version: '1.2.0', file: '/work/app/node_modules/@acme/i18n/compiler.js', mtimeMs: 1766000000000 }]
 *
 * @param projectDir - The folder of the project, holding its `package.json`.
 * @param listed - The packages whose extensions the project accepts, the `compilerExtensions` of its `xaendar.json`.
 * @returns The entries sorted by the name of their package, the module of a package before its signals, empty when the
 *   project depends on none or has no `package.json`, and the packages whose extension the project does not list.
 * @throws If a package whose extension is accepted declares a path that is not a file of its own, or a file that is
 *   missing, or if the signals of any package cannot be read.
 */
export function findCompilerExtensionEntries(projectDir: string, listed: readonly string[] = []): DependencyExtensions {
  const root = toPosixPath(projectDir);
  const found: DependencyExtensions = { entries: [], unlisted: [] };
  if (existsSync(`${root}/package.json`)) {
    collectCompilerExtensions(root, readDependencyNames(readPackageJson(root), true), listed, new Set(), found);
  }

  found.entries.sort((a, b) => a.name === b.name ? 0 : a.name < b.name ? -1 : 1);
  found.unlisted.sort();
  return found;
}

/**
 * Finds the module of the compiler extension a package provides, looked for by its name as a module is imported from a
 * folder: in the `node_modules` folder of it or of the nearest one above holding the package.
 *
 * @param dir - The folder the package is imported from.
 * @param name - The name of the package.
 * @returns The entry, `undefined` when the package is not installed or declares no extension.
 * @throws If its `package.json` declares a path that is not a file of the package, or a file that is missing.
 */
export function findCompilerExtensionEntry(dir: string, name: string): CompilerExtensionEntry | undefined {
  return findPackageExtensionEntries(dir, name).find(({ signals }) => !signals);
}

/**
 * Finds what a package provides the compiler, looked for by its name like {@link findCompilerExtensionEntry}: the module of
 * its extension, then the signals its `package.json` declares.
 *
 * @param dir - The folder the package is imported from.
 * @param name - The name of the package.
 * @returns The entries, none when the package is not installed or declares nothing.
 * @throws If its `package.json` declares a path that is not a file of the package, a file that is missing, or signals that
 *   cannot be read.
 */
export function findPackageExtensionEntries(dir: string, name: string): CompilerExtensionEntry[] {
  const root = findDependencyRoot(toPosixPath(dir), name);
  const extension = root === undefined ? undefined : readExtensionPackage(root);
  return extension ? toEntries(extension) : [];
}

/**
 * Collects the packages providing something to the compiler among some dependencies of a package, and among the dependencies
 * of those packages.
 *
 * @param dir - The folder of the package depending on them, which their `node_modules` folders are found from.
 * @param names - The names of the dependencies.
 * @param listed - The packages whose extensions the project accepts, besides the ones of `@xaendar/*`.
 * @param visited - The roots of the packages already read.
 * @param found - The entries and the packages not listed, filled.
 * @throws If the `package.json` of a package cannot give its extension (see {@link readExtensionPackage}).
 */
function collectCompilerExtensions(dir: string, names: readonly string[], listed: readonly string[], visited: Set<string>, found: DependencyExtensions): void {
  for (let i = 0; i < names.length; i++) {
    const root = findDependencyRoot(dir, names[i]);
    if (root !== undefined && !visited.has(root)) {
      visited.add(root);
      const extension = readExtensionPackage(root);
      if (!extension) {
        continue;
      }

      // By the name it is installed under: the one its own package.json gives may be any
      if (names[i].startsWith('@xaendar/') || listed.includes(names[i])) {
        found.entries.push(...toEntries(extension));
        collectCompilerExtensions(root, readDependencyNames(extension.packageJson, false), listed, visited, found);
        continue;
      }

      found.entries.push(...toEntries({ ...extension, module: undefined }));
      if (extension.module !== undefined) {
        found.unlisted.push(names[i]);
      }
    }
  }
}

/**
 * Reads what the `package.json` of a package tells of what it provides the compiler. A package is read once, and again when
 * its `package.json` changes.
 *
 * @param root - The absolute path of the root of the package, with forward slashes.
 * @returns What it provides, `undefined` when the package declares neither an extension nor signals.
 * @throws If its signals cannot be read.
 */
function readExtensionPackage(root: string): ExtensionPackage | undefined {
  const mtime = statSync(`${root}/package.json`).mtimeMs;
  const cached = extensionPackages.get(root);
  if (cached?.mtime === mtime) {
    return cached.extension;
  }

  const packageJson = readPackageJson(root);
  const { compilerExtension: module, signals } = packageJson.xaendar ?? {};
  let extension: ExtensionPackage | undefined;
  if (module !== undefined || signals !== undefined) {
    const name = packageJson.name ?? root;
    if (signals !== undefined) {
      assertSignalExports(signals, `The signals of ${name}, xaendar.signals of its package.json,`);
    }

    extension = { name, version: packageJson.version ?? '', module, signals, root, mtimeMs: mtime, packageJson };
  }

  extensionPackages.set(root, { mtime, extension });
  return extension;
}

/**
 * Gives the entries of a package providing something to the compiler: the module of its extension, with the time it was
 * modified at, read each time (the module is not the `package.json`, whose change reads the package again), then its signals.
 *
 * @param extension - The package.
 * @returns The entries.
 * @throws If the path of the module is not a file of the package, or the module is missing.
 */
function toEntries({ name, version, module, signals, root, mtimeMs }: ExtensionPackage): CompilerExtensionEntry[] {
  const entries = new Array<CompilerExtensionEntry>();
  if (module !== undefined) {
    if (!isPackagePath(module)) {
      throw new Error(`The compiler extension of ${name}, ${String(module)}, is not a file of the package: write xaendar.compilerExtension of its package.json as a path inside it, e.g. ./compiler.js`);
    }

    const file = toPackageFile(root, module);
    try {
      entries.push({ name, version, file, mtimeMs: statSync(file).mtimeMs });
    } catch (error) {
      throw new Error(`Cannot find the compiler extension of ${name}, ${file}: build the package, or write xaendar.compilerExtension of its package.json as the path of its module`, { cause: error });
    }
  }

  if (signals) {
    entries.push({ name, version, file: `${root}/package.json`, mtimeMs, signals });
  }

  return entries;
}

/**
 * Collects the compiled libraries among some dependencies of a package, and among the dependencies of those libraries.
 *
 * @param dir - The folder of the package depending on them, which their `node_modules` folders are found from.
 * @param names - The names of the dependencies.
 * @param visited - The roots of the packages already read.
 * @param libraries - The libraries, filled.
 * @throws If the manifest of a library cannot be read (see {@link readLibrary}).
 */
function collectLibraries(dir: string, names: readonly string[], visited: Set<string>, libraries: PackageLibrary[]): void {
  for (let i = 0; i < names.length; i++) {
    const root = findDependencyRoot(dir, names[i]);
    if (root !== undefined && !visited.has(root)) {
      visited.add(root);
      const library = readLibrary(root);
      if (library) {
        libraries.push(library);
        collectLibraries(root, readDependencyNames(library.packageJson, false), visited, libraries);
      }
    }
  }
}

/**
 * Reads the names of the dependencies of a package: the ones it runs with, and, for the project, the ones it is
 * developed with too.
 *
 * @param packageJson - The `package.json` of the package.
 * @param development - Whether the dependencies of the development count.
 * @returns The names.
 */
export function readDependencyNames(packageJson: PackageJson, development: boolean): string[] {
  const groups = [packageJson.dependencies, packageJson.peerDependencies, packageJson.optionalDependencies];
  if (development) {
    groups.push(packageJson.devDependencies);
  }

  const names = new Array<string>();
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (group) {
      const keys = Object.keys(group);
      for (let j = 0; j < keys.length; j++) {
        names.push(keys[j]);
      }
    }
  }

  return names;
}

/**
 * Reads the compiled library described by the `package.json` of a package.
 *
 * @param root - The absolute path of the root of the package.
 * @param packageJson - The `package.json` of the package.
 * @returns The library, `undefined` when the `package.json` points to no manifest.
 * @throws If the manifest cannot be read, or the library cannot run with the `@xaendar/core` it imports.
 */
function loadLibrary(root: string, packageJson: PackageJson): PackageLibrary | undefined {
  const manifestPath = packageJson.xaendar?.manifest;
  if (manifestPath === undefined) {
    return undefined;
  }

  if (!isPackagePath(manifestPath)) {
    throw new Error(`The manifest of ${packageJson.name}, ${manifestPath}, is not a file of the package: write xaendar.manifest of its package.json as a path inside it, e.g. ./xaendar-manifest.json`);
  }

  const path = toPackageFile(root, manifestPath);
  let manifest: unknown;
  try {
    manifest = readJsonFile(path);
  } catch (error) {
    throw new Error(`Cannot read the manifest of ${packageJson.name}, ${path}: ${error}`, { cause: error });
  }

  // A later format may be shaped otherwise: told before its fields are checked
  if (isRecord(manifest)) {
    checkFormat(manifest);
  }

  const invalid = isRecord(manifest) ? findInvalidDeclaration(manifest, packageJson) : 'it is not an object';
  if (invalid !== undefined) {
    throw new Error(`The manifest of ${packageJson.name}, ${path}, is not one Xaendar writes: ${invalid}. Build the library again with xd build.`);
  }

  // The checks above make it one
  const library = manifest as LibraryManifest;
  checkCoreVersion(library, root);
  return { root, packageJson, manifest: library, subpaths: readSubpaths(packageJson, root), metadatas: new Map() };
}

/**
 * Tells whether a value read from a manifest is an object holding fields, as JSON writes one: not `null` nor a list.
 *
 * @param value - The value.
 * @returns `true` for an object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Finds what a manifest holds that Xaendar never writes in one: the code generated for the templates of an application
 * writes the names of its components, directives, inputs and events as they are (`name: 'label'`), so a manifest is
 * read only when they are names a template or a class declares, and its paths only when they are inside the package.
 * Every field read is checked to have the type Xaendar writes, so that a manifest damaged otherwise is told by this
 * error naming its package, never by a `TypeError` of the code reading it.
 *
 * N.B. A manifest comes from a package of `node_modules`, not from the project: a name holding a quote would write code
 * into the application (`"property": "x'+alert(1)+'"`), and a path out of the package would read another one. Do not
 * read a manifest without this check.
 *
 * @param manifest - The manifest, its format checked (see {@link checkFormat}).
 * @param packageJson - The `package.json` of its package.
 * @returns What is wrong, `undefined` when nothing is.
 */
function findInvalidDeclaration({ schemaVersion, name, version, xaendar, ssr, exports, declarations }: Record<string, unknown>, packageJson: PackageJson): string | undefined {
  if (schemaVersion !== LIBRARY_FORMAT) {
    return `it has the format ${String(schemaVersion)}`;
  }

  if (name !== packageJson.name) {
    return `it names the package ${String(name)}`;
  }

  if (typeof version !== 'string') {
    return `it has the version ${String(version)}`;
  }

  if (typeof xaendar !== 'string' || !VERSION.test(xaendar)) {
    return `it was compiled by Xaendar ${String(xaendar)}`;
  }

  if (typeof ssr !== 'boolean') {
    return `it renders on the server: ${String(ssr)}`;
  }

  if (!isRecord(declarations)) {
    return 'it has declarations that are not an object';
  }

  const keys = Object.keys(declarations);
  for (let i = 0; i < keys.length; i++) {
    const declaration = declarations[keys[i]];
    const invalid = isRecord(declaration) ? findInvalidMembers(declaration) : 'is not an object';
    if (invalid !== undefined) {
      return `${keys[i]} ${invalid}`;
    }
  }

  if (!isRecord(exports)) {
    return 'it has exports that are not an object';
  }

  const subpaths = Object.keys(exports);
  for (let i = 0; i < subpaths.length; i++) {
    const exported = exports[subpaths[i]];
    if (!isRecord(exported)) {
      return `the exports of ${subpaths[i]} are not an object`;
    }

    const names = Object.keys(exported);
    for (let j = 0; j < names.length; j++) {
      const key = exported[names[j]];
      if (typeof key !== 'string' || !Object.hasOwn(declarations, key)) {
        return `the export ${names[j]} of ${subpaths[i]} has no declaration`;
      }
    }
  }

  return undefined;
}

/**
 * Finds what a declaration of a manifest holds that Xaendar never writes in one (see {@link findInvalidDeclaration}).
 *
 * @param declaration - The declaration.
 * @returns What is wrong, `undefined` when nothing is.
 */
function findInvalidMembers(declaration: Record<string, unknown>): string | undefined {
  const { type, className, exportName, selector, extends: extended, module, types, typeParameters, ssr, formAssociated } = declaration;
  if (type !== 'component' && type !== 'directive') {
    return `is a ${String(type)}, neither a component nor a directive`;
  }

  if (typeof className !== 'string' || !isValidIdentifier(className)) {
    return `has the class name ${String(className)}`;
  }

  if (exportName !== undefined && exportName !== 'default' && !(typeof exportName === 'string' && isValidIdentifier(exportName))) {
    return `has the export name ${String(exportName)}`;
  }

  if (!isName(selector)) {
    return `has the selector ${String(selector)}`;
  }

  if (extended !== undefined && !isName(extended)) {
    return `extends ${String(extended)}`;
  }

  if (module !== '.' && !isPackagePath(module)) {
    return `has the module ${String(module)}, not a path of the exports of the package`;
  }

  if (!isPackagePath(types)) {
    return `has the declarations ${String(types)}, not a file of the package`;
  }

  if (typeParameters !== undefined && !(Array.isArray(typeParameters) && typeParameters.every(isTypeParameter))) {
    return 'has type parameters that are not a list of names';
  }

  if (ssr !== undefined && !(isRecord(ssr) && ssr.render === false && (ssr.hydrate === undefined || typeof ssr.hydrate === 'string'))) {
    return 'renders on the server otherwise than with render: false';
  }

  if (formAssociated !== undefined && formAssociated !== true) {
    return `is a field of a form: ${String(formAssociated)}`;
  }

  return findInvalidBindings(declaration) ?? findInvalidParts(declaration);
}

/**
 * Finds what the inputs, the events and the content templates of a declaration of a manifest hold that Xaendar never
 * writes in one (see {@link findInvalidDeclaration}).
 *
 * @param declaration - The declaration.
 * @returns What is wrong, `undefined` when nothing is.
 */
function findInvalidBindings({ inputs, events, contentTemplates }: Record<string, unknown>): string | undefined {
  if (!Array.isArray(inputs)) {
    return 'has inputs that are not a list';
  }

  if (!Array.isArray(events)) {
    return 'has events that are not a list';
  }

  if (contentTemplates !== undefined && !Array.isArray(contentTemplates)) {
    return 'has content templates that are not a list';
  }

  for (let i = 0; i < inputs.length; i++) {
    const input: unknown = inputs[i];
    if (!isRecord(input)) {
      return 'has an input that is not an object';
    }

    const { name, property, type, required, exposed, attribute } = input;
    if (!isName(name) || (property !== undefined && !isMemberName(property))) {
      return `has the input ${String(property ?? name)}`;
    }

    if (typeof type !== 'string' || (required !== undefined && required !== true) || (exposed !== undefined && exposed !== true)) {
      return `has the input ${property ?? name} described otherwise than by a type`;
    }

    if (attribute !== undefined && !isName(attribute)) {
      return `has the input ${property ?? name} written by the attribute ${String(attribute)}`;
    }
  }

  for (let i = 0; i < events.length; i++) {
    const event: unknown = events[i];
    if (!isRecord(event) || !isName(event.name) || typeof event.type !== 'string' || (event.exposed !== undefined && event.exposed !== true)) {
      return `has the event ${isRecord(event) ? String(event.name) : String(event)}`;
    }
  }

  const invalidTemplate: unknown = contentTemplates?.find((template: unknown) => !isRecord(template) || !isMemberName(template.name) || typeof template.type !== 'string' || !CONTENT_TEMPLATE_KINDS.includes(template.kind as string));
  if (invalidTemplate !== undefined) {
    return isRecord(invalidTemplate) ? `has the content template ${String(invalidTemplate.name)} read as ${String(invalidTemplate.kind)}` : `has the content template ${String(invalidTemplate)}`;
  }

  return undefined;
}

/**
 * Finds what the parts of a declaration of a manifest hold that Xaendar never writes in one (see
 * {@link findInvalidDeclaration}).
 *
 * @param declaration - The declaration.
 * @returns What is wrong, `undefined` when nothing is.
 */
function findInvalidParts({ parts }: Record<string, unknown>): string | undefined {
  if (parts === undefined) {
    return undefined;
  }

  if (!isRecord(parts) || !Array.isArray(parts.names) || (parts.open !== undefined && parts.open !== true)) {
    return 'has parts that are not a list of names';
  }

  const invalidPart: unknown = parts.names.find((name: unknown) => typeof name !== 'string' || !PART_NAME.test(name));
  if (invalidPart !== undefined) {
    return `has the part ${String(invalidPart)}`;
  }

  return undefined;
}

/**
 * Tells whether a type parameter of a manifest is one Xaendar writes: a name, whether it has a default type, `isConst` and
 * `isConstrained` `true` or left out.
 *
 * @param parameter - The type parameter.
 * @returns `true` when it is.
 */
function isTypeParameter(parameter: unknown): boolean {
  return isRecord(parameter) && isMemberName(parameter.name) && typeof parameter.hasDefault === 'boolean' && (parameter.isConst === undefined || parameter.isConst === true) && (parameter.isConstrained === undefined || parameter.isConstrained === true);
}

/**
 * Tells whether a name of a manifest is one a template can write: a selector, an input or an event.
 *
 * @param name - The name.
 * @returns `true` for a text holding no character a name of a template cannot hold (`isForbiddenNameChar`).
 */
function isName(name: unknown): name is string {
  return typeof name === 'string' && name !== '' && findForbiddenNameChar(name) === -1;
}

/**
 * Tells whether a name of a manifest is the one of a member of a class: the accessor of an input, a content template,
 * a type parameter.
 *
 * @param name - The name.
 * @returns `true` for a name of JavaScript, a reserved word included.
 */
function isMemberName(name: unknown): name is string {
  return typeof name === 'string' && MEMBER_NAME.test(name);
}

/**
 * Tells whether a path of a manifest or of the `package.json` of a library leads to a file of its package: relative to
 * its root, `./` first, and never into a folder above.
 *
 * @param path - The path.
 * @returns `true` for a path inside the package.
 */
function isPackagePath(path: unknown): path is string {
  return typeof path === 'string' && path.startsWith('./') && !path.split(/[/\\]/).includes('..');
}

/**
 * Gives the absolute path of a file of a package.
 *
 * N.B. Not `posix.join`, which leaves one of the two slashes a network share starts with (`//server/share`): Windows would
 * read the file on the current drive, and run the compiler extension another user wrote there.
 *
 * @param root - The absolute path of the root of the package, with forward slashes.
 * @param path - The path of the file, as the `package.json` writes it (`./compiler.js`).
 * @returns The path, with forward slashes.
 */
function toPackageFile(root: string, path: string): string {
  return `${root}/${posix.normalize(path)}`;
}

/**
 * Checks that a library has the format this version of Xaendar reads, when its manifest tells one: a manifest telling none
 * is not one Xaendar writes (see {@link findInvalidDeclaration}). The code of another format would fail in the browser,
 * where nothing names the library.
 *
 * @param manifest - The manifest.
 * @throws If the library has another format.
 */
function checkFormat({ schemaVersion, name, version, xaendar }: Record<string, unknown>): void {
  if (typeof schemaVersion === 'number' && schemaVersion < LIBRARY_FORMAT) {
    throw new Error(`${String(name)} ${String(version)} was compiled by Xaendar ${String(xaendar)}, whose compiled templates this version does not run: install a version of ${String(name)} built with this version of Xaendar, or build it again with xd build.`);
  }

  if (typeof schemaVersion === 'number' && schemaVersion > LIBRARY_FORMAT) {
    throw new Error(`The manifest of ${String(name)} ${String(version)} has the format ${schemaVersion}, which this version of Xaendar does not read: update the Xaendar packages of the project.`);
  }
}

/**
 * Checks that the `@xaendar/core` the code of a library imports, when it is found, can run it: the same major version as
 * the one compiling the library, not an older one, since the code calls the internal helpers of that version.
 *
 * @param manifest - The manifest of the library.
 * @param root - The absolute path of the root of the package.
 * @throws If the version of `@xaendar/core` cannot run the library.
 */
function checkCoreVersion({ name, version, xaendar }: LibraryManifest, root: string): void {
  const coreRoot = findDependencyRoot(root, '@xaendar/core');
  const core = coreRoot === undefined ? undefined : readPackageJson(coreRoot).version;
  if (core !== undefined && !isCompatibleVersion(core, xaendar)) {
    throw new Error(`${name} ${version} was compiled by Xaendar ${xaendar}, and needs @xaendar/core ${xaendar} or a later ${parseVersion(xaendar)[0]}.x version: the project has ${core}.`);
  }
}

/**
 * Tells whether a version of `@xaendar/core` runs the code compiled by another version of Xaendar: the same major
 * version, not an older one.
 *
 * @param installed - The version of `@xaendar/core`.
 * @param required - The version of Xaendar compiling the code.
 * @returns `true` when it does.
 */
function isCompatibleVersion(installed: string, required: string): boolean {
  const [major, minor, patch] = parseVersion(installed);
  const [requiredMajor, requiredMinor, requiredPatch] = parseVersion(required);
  return major === requiredMajor && (minor > requiredMinor || (minor === requiredMinor && patch >= requiredPatch));
}

/**
 * Reads the numbers of a version (`1.4.2-rc.1` → `[1, 4, 2]`).
 *
 * @param version - The version.
 * @returns Its major, minor and patch numbers.
 */
function parseVersion(version: string): number[] {
  return version.split(/[-+]/)[0].split('.').map(Number);
}

/**
 * Reads the paths of the `exports` of a package, keyed by the declaration file each one leads TypeScript to (its
 * `types`).
 *
 * @param packageJson - The `package.json` of the package.
 * @param root - The absolute path of the root of the package.
 * @returns The paths, keyed by the normalized path of their declaration file.
 */
function readSubpaths({ exports }: PackageJson, root: string): Map<string, string> {
  const subpaths = new Map<string, string>();
  if (exports) {
    const paths = Object.keys(exports);
    for (let i = 0; i < paths.length; i++) {
      const conditions = exports[paths[i]];
      if (typeof conditions === 'object' && conditions !== null && 'types' in conditions && typeof conditions.types === 'string') {
        subpaths.set(normalizeFileName(toPackageFile(root, conditions.types)), paths[i]);
      }
    }
  }

  return subpaths;
}

/**
 * Returns the metadata of a component or of a directive of a library, read from its manifest the first time.
 *
 * @param library - The library.
 * @param key - The key of its declaration in the manifest.
 * @returns The metadata.
 */
function getLibraryMetadata(library: PackageLibrary, key: string): LibraryComponentMetadata | LibraryDirectiveMetadata {
  let metadata = library.metadatas.get(key);
  if (!metadata) {
    metadata = toLibraryMetadata(library.manifest.declarations[key], library.manifest, library.root);
    library.metadatas.set(key, metadata);
  }

  return metadata;
}

/**
 * Finds the root of the package a folder belongs to: the nearest folder holding a `package.json`, the folder itself
 * included.
 *
 * @param dir - The absolute path of the folder.
 * @returns The root, with forward slashes, `undefined` when no folder above holds a `package.json`.
 */
export function findPackageRoot(dir: string): string | undefined {
  let current = dir;
  while (!existsSync(`${current}/package.json`)) {
    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }

    current = parent;
  }

  return toPosixPath(current);
}

/**
 * Finds the root of the package a package imports by a name, as Node finds it: in the `node_modules` folder of its own
 * folder or of the nearest one above holding it. A linked package is found at its real path, the one TypeScript
 * resolves its files to. A project installed by yarn with no `node_modules` (Plug'n'Play) tells where each one is.
 *
 * @param dir - The absolute path of the folder of the package importing it.
 * @param name - The name of the package.
 * @returns The root, with forward slashes, `undefined` when it is not installed.
 */
export function findDependencyRoot(dir: string, name: string): string | undefined {
  const pnp = (Module as PnpModule).findPnpApi?.(`${dir}/`);
  if (pnp) {
    try {
      const root = pnp.resolveToUnqualified(name, `${dir}/`);
      return root === null ? undefined : toPosixPath(root);
    } catch {
      // The package importing it does not declare it, or it is an optional one nobody installed
      return undefined;
    }
  }

  let current = dir;
  while (!existsSync(`${current}/node_modules/${name}/package.json`)) {
    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }

    current = parent;
  }

  return toPosixPath(realpathSync(`${current}/node_modules/${name}`));
}

/**
 * Reads the `package.json` of a package.
 *
 * @param root - The absolute path of the root of the package.
 * @returns Its content.
 */
export function readPackageJson(root: string): PackageJson {
  return readJsonFile(`${root}/package.json`) as PackageJson;
}

/**
 * Reads a JSON file of a project or of a package. A link to a device is no file: the project opened in an editor may be of
 * others, and `/dev/zero` never ends.
 *
 * @param path - The path of the file.
 * @returns Its content.
 * @throws When it is no file, cannot be read or is not JSON.
 */
function readJsonFile(path: string): unknown {
  if (!statSync(path).isFile()) {
    throw new Error(`${path} is not a file`);
  }

  return JSON.parse(readFileSync(path, 'utf-8'));
}

/**
 * Writes a path with forward slashes, as TypeScript names the files.
 *
 * @param path - The path.
 * @returns The path, with forward slashes.
 */
function toPosixPath(path: string): string {
  return path.replaceAll('\\', '/');
}

/**
 * Normalizes a path to compare it with another one written in another way: with forward slashes and a lowercase drive
 * letter, as the paths of a file may differ in both on Windows.
 *
 * N.B. The first character is lowered whatever it is: the paths compared are absolute, so it is the drive letter on
 * Windows and `/` elsewhere, which stays as it is. Lowering only a drive letter would need a branch (or a callback of
 * `replace`) that runs on Windows only, and the coverage, enforced at 100%, would fail on the other systems, the Linux
 * runners of the CI included. Do not replace it with a test of the drive letter.
 *
 * @param fileName - The absolute path.
 * @returns The normalized path.
 */
function normalizeFileName(fileName: string): string {
  const path = toPosixPath(fileName);
  return `${path.charAt(0).toLowerCase()}${path.slice(1)}`;
}
