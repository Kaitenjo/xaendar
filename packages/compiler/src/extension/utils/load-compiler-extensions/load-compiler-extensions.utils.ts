import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { EMPTY_REGISTRY } from '../../../costants/empty-registry.constant';
import { EXTENSION_API_VERSION } from '../../../costants/extension-api-version.constant';
import type { CompilerExtensionEntry } from '../../../types/compiler-extension-entry.type';
import { findCompilerExtensionEntries, findPackageExtensionEntries } from '../../../utils/package-libraries/package-libraries.utils';
import type { CompilerExtensionSource } from '../../types/compiler-extension-source.type';
import type { CompilerExtension } from '../../types/compiler-extension.type';
import type { ExtensionSignalExports } from '../../types/extension-signal-exports.type';
import type { LoadCompilerExtensionsOptions } from '../../types/load-compiler-extensions-options.type';
import type { LoadedCompilerExtensions } from '../../types/loaded-compiler-extensions.type';
import { createRegistry } from '../create-registry/create-registry.utils';
import { defineExtension } from '../define-extension/define-extension.utils';
import { importExtensionModule } from '../import-extension-module/import-extension-module.utils';

/**
 * What the loader holds of a module it loads: its entry, and how the messages name it.
 */
type Candidate = {
  readonly entry: CompilerExtensionEntry;
  /**
   * Whether `compilerExtensions` of `xaendar.json` lists it.
   */
  readonly listed: boolean;
  /**
   * The package providing it, `undefined` for a file.
   */
  readonly package: string | undefined;
  /**
   * What names it in the messages.
   */
  readonly label: string;
};

/**
 * The extensions of a project that has none, shared by all of them.
 */
const NO_EXTENSIONS: LoadedCompilerExtensions = { extensions: [], registry: EMPTY_REGISTRY, fingerprint: '', sources: [], unlisted: [] };

/**
 * What the projects loaded last hold, by the folder of the project: the extensions are loaded again only when what
 * identifies them changes (see {@link LoadedCompilerExtensions.fingerprint}). The loading is kept as a promise, so that
 * two requests at once load the modules once.
 */
const loaded = new Map<string, { readonly fingerprint: string, readonly extensions: Promise<LoadedCompilerExtensions> }>();

/**
 * Loads the compiler extensions of a project: the ones its `xaendar.json` lists (`compilerExtensions`, in the order they
 * are written), then the ones of the packages of Xaendar it depends on, sorted by the name of their package. A package of
 * anyone else declaring one runs no code until the project lists it (see `findCompilerExtensionEntries`): its name is given
 * in `unlisted`, for the tool to tell (see `describeUnlistedExtensions`). Each module is imported (see
 * {@link importExtensionModule}) and its default export, or its `extensions` export, taken: a `CompilerExtension`, as `defineExtension`
 * returns it, or an array of them, each one checked as `defineExtension` and `createRegistry` check them. A package
 * listed that is a dependency too is loaded once, in the place it is listed. The signals the `package.json` of a package
 * declares (`xaendar.signals`) are an extension holding them alone, named by the path of the file
 * (`@xaendar/http/package.json`): nothing is imported for them, and the package may provide an extension besides.
 *
 * It is asynchronous and for Node only, and runs outside the synchronous compilation: the tools call it once, when a
 * project starts, and give the registry to every call of the compiler. A project without extensions gets the empty registry
 * with no file read but the `package.json` of its dependencies, which the search of its libraries reads as well. For as
 * long as the extensions have the same fingerprint (same packages, versions and modules modified at the same time), the
 * project gets the same object, so the caches keyed by the registry stay valid.
 *
 * N.B. Node never frees an ES module it has imported: a module changed is imported again under another URL, and the old one
 * stays in memory. What it imports is imported again with it only in the language server (see {@link importExtensionModule}):
 * a build takes the new code of those modules in a new process.
 *
 * @example
 * const { registry } = await loadCompilerExtensions(process.cwd(), { compilerExtensions: ['./tools/compiler-extension.js'] });
 * await compile(template, { signals, templateDir, cache, extensions: registry });
 *
 * @param projectDir - The folder of the project, holding its `package.json`.
 * @param options - The extensions its `xaendar.json` lists, and the folder of the file.
 * @returns The extensions, their registry, their fingerprint and where each one comes from.
 * @throws If a listed package or file cannot be found, a module cannot be imported or exports no extension, an extension
 *   is not valid or written for another API of the compiler, two extensions share a name, or the extensions cannot be used
 *   together: the error names the package or the file.
 */
export async function loadCompilerExtensions(projectDir: string, options: LoadCompilerExtensionsOptions = {}): Promise<LoadedCompilerExtensions> {
  const { candidates, unlisted } = findCandidates(projectDir, options.compilerExtensions ?? [], options.configDir ?? projectDir);
  if (!candidates.length) {
    loaded.delete(resolve(projectDir));
    return unlisted.length ? { ...NO_EXTENSIONS, unlisted } : NO_EXTENSIONS;
  }

  const fingerprint = candidates.map(({ entry: { name, version, file, mtimeMs } }) => `${name}@${version}:${file}:${mtimeMs}`).concat(unlisted).join('|');
  const key = resolve(projectDir);
  const cached = loaded.get(key);
  if (cached?.fingerprint === fingerprint) {
    return cached.extensions;
  }

  const extensions = loadCandidates(candidates, unlisted, fingerprint, projectDir);
  loaded.set(key, { fingerprint, extensions });
  try {
    return await extensions;
  } catch (error) {
    // A failure is not kept: the next call loads again, once the package is fixed
    loaded.delete(key);
    throw error;
  }
}

/**
 * Forgets the extensions loaded, so that the next call of {@link loadCompilerExtensions} loads them again: for the specs,
 * which write their modules to the same path with different content.
 */
export function clearCompilerExtensionsCache(): void {
  loaded.clear();
}

/**
 * Finds the modules a project loads: the ones listed first, then the ones of its dependencies, but for the ones listed.
 *
 * @param projectDir - The folder of the project.
 * @param listed - The `compilerExtensions` of its `xaendar.json`.
 * @param configDir - The folder of the file.
 * @returns The modules, in the order they are loaded, and the dependencies whose extension is not listed.
 * @throws If a listed package or file cannot be found, or a dependency declares a module that is not one of its files.
 */
function findCandidates(projectDir: string, listed: readonly string[], configDir: string): { readonly candidates: Candidate[], readonly unlisted: readonly string[] } {
  const { entries, unlisted } = findCompilerExtensionEntries(projectDir, listed);
  const candidates = listed.flatMap(specifier => findListed(specifier, configDir, entries));
  const files = new Set(candidates.map(({ entry }) => entry.file));
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!files.has(entry.file)) {
      candidates.push({ entry, listed: false, package: entry.name, label: `${entry.name} (dependency)` });
    }
  }

  return { candidates, unlisted };
}

/**
 * Finds what a name of `compilerExtensions` leads to: a file when it starts with `.`, a package otherwise, installed where
 * the file reaches it or among the dependencies of the project (the ones of a library of a workspace, or of another
 * package listed, may be installed beside it alone).
 *
 * @param specifier - The name, as written in `xaendar.json`.
 * @param configDir - The folder of the file.
 * @param dependencies - What the dependencies of the project provide.
 * @returns The module, and the signals the package declares.
 * @throws If the file or the package cannot be found, or the package declares no extension.
 */
function findListed(specifier: string, configDir: string, dependencies: readonly CompilerExtensionEntry[]): Candidate[] {
  const label = `${specifier} (compilerExtensions of xaendar.json)`;
  if (specifier.startsWith('.')) {
    const file = resolve(configDir, specifier).replaceAll('\\', '/');
    let mtimeMs: number;
    try {
      mtimeMs = statSync(file).mtimeMs;
    } catch (error) {
      throw new Error(`Cannot find the compiler extension ${label}, ${file}: write the path of its module relative to the folder of xaendar.json, e.g. "./tools/compiler-extension.js"`, { cause: error });
    }

    return [{ entry: { name: specifier, version: '', file, mtimeMs }, listed: true, package: undefined, label }];
  }

  const reached = findPackageExtensionEntries(configDir, specifier);
  const entries = reached.length ? reached : dependencies.filter(({ name }) => name === specifier);
  if (!entries.length) {
    throw new Error(`Cannot find the compiler extension ${label}: install the package, and declare its module in its package.json as "xaendar": { "compilerExtension": "./compiler.js" } (or list the path of a file, e.g. "./tools/compiler-extension.js")`);
  }

  return entries.map(entry => ({ entry, listed: true, package: entry.name, label }));
}

/**
 * Imports the modules, checks their extensions and builds their registry.
 *
 * @param candidates - The modules, in the order they are loaded.
 * @param unlisted - The packages whose extension the project does not list.
 * @param fingerprint - What identifies them.
 * @param projectDir - The folder of the project.
 * @returns The extensions loaded.
 * @throws If a module cannot be imported or exports no valid extension, two extensions share a name, or they cannot be
 *   used together.
 */
async function loadCandidates(candidates: readonly Candidate[], unlisted: readonly string[], fingerprint: string, projectDir: string): Promise<LoadedCompilerExtensions> {
  const extensions = new Array<CompilerExtension>();
  const sources = new Array<CompilerExtensionSource>();
  const names = new Map<string, Candidate>();
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const { entry: { name, file, version, mtimeMs, signals }, listed } = candidate;
    const found = signals ? [createSignalExtension(name, signals)] : await importExtensions(candidate, projectDir);
    for (let j = 0; j < found.length; j++) {
      const extension = found[j];
      const first = names.get(extension.name);
      if (first) {
        throw new Error(`The compiler extension "${extension.name}" is provided twice, by ${first.label}, ${first.entry.file}, and by ${candidate.label}, ${file}: list or install it once`);
      }

      names.set(extension.name, candidate);
      extensions.push(extension);
      sources.push({ extension: extension.name, package: candidate.package, version, file, mtimeMs, listed });
    }
  }

  try {
    return { extensions, registry: createRegistry(extensions), fingerprint, sources, unlisted };
  } catch (error) {
    throw new Error(`The compiler extensions of the project cannot be used together: ${(error as Error).message}`, { cause: error });
  }
}

/**
 * Creates the extension holding the signals the `package.json` of a package declares, and nothing else.
 *
 * @param name - The name of the package, the module exporting them.
 * @param signals - The signals, already checked.
 * @returns The extension, frozen.
 */
function createSignalExtension(name: string, { functions, types }: ExtensionSignalExports): CompilerExtension {
  return defineExtension({ name: `${name}/package.json`, apiVersion: EXTENSION_API_VERSION, signalModules: [{ module: name, functions, types }] });
}

/**
 * Imports a module and reads the extensions it exports, each one checked on its own.
 *
 * @param candidate - The module.
 * @param projectDir - The folder of the project.
 * @returns The extensions, frozen.
 * @throws If it cannot be imported, exports none, or one is not valid.
 */
async function importExtensions({ entry, label }: Candidate, projectDir: string): Promise<CompilerExtension[]> {
  const { file } = entry;
  let exported: unknown;
  try {
    const module = await importExtensionModule(entry, projectDir);
    exported = module.default ?? module.extensions;
  } catch (error) {
    throw new Error(`Cannot load the compiler extension of ${label}, ${file}: ${(error as Error).message}`, { cause: error });
  }

  if (exported === undefined) {
    throw new Error(`The compiler extension of ${label}, ${file}, exports none: export default defineExtension({ name: '@acme/fake', apiVersion: EXTENSION_API_VERSION, … }), or an array of them`);
  }

  const items: unknown[] = Array.isArray(exported) ? exported : [exported];
  const extensions = new Array<CompilerExtension>(items.length);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!isExtension(item)) {
      throw new Error(`The compiler extension of ${label}, ${file}, is not valid: ${describe(item)} is not a compiler extension, which has a name and an apiVersion: export default defineExtension({ name: '@acme/fake', apiVersion: EXTENSION_API_VERSION, … })`);
    }

    try {
      extensions[i] = defineExtension(item);
      // Each one checked on its own, so that the message names the module an invalid one comes from
      createRegistry([extensions[i]]);
    } catch (error) {
      throw new Error(`The compiler extension of ${label}, ${file}, is not valid: ${(error as Error).message}`, { cause: error });
    }
  }

  return extensions;
}

/**
 * Tells whether a value has the fields every compiler extension has.
 *
 * @param value - The value.
 * @returns `true` for an object with a name and an `apiVersion`.
 */
function isExtension(value: unknown): value is CompilerExtension {
  return typeof value === 'object' && value !== null && typeof (value as CompilerExtension).name === 'string' && typeof (value as CompilerExtension).apiVersion === 'number';
}

/**
 * Describes a value that is not an extension, for the message of the error.
 *
 * @param value - The value.
 * @returns What it is.
 */
function describe(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  return Array.isArray(value) ? 'an array' : `a value of type ${typeof value}`;
}
