import { getOrInsertComputed } from '@xaendar/common';
import { posix } from 'node:path';
import { createSourceFile, forEachChild, isAwaitExpression, isForOfStatement, isFunctionLike, type Node, ScriptTarget } from 'typescript';
import { minifySync, parseSync, type Rolldown } from 'vite';

/**
 * What {@link removeLoaderImports} reads of the context of a hook of the build.
 */
type ModuleGraph = Pick<Rolldown.PluginContext, 'getModuleInfo'>;

/**
 * The files of a build by their names, the ones they have until their content is known.
 */
type Chunks = Readonly<Record<string, Rolldown.RenderedChunk>>;

/**
 * A build, with what was found of its files, by their names, and of its modules, by their ids.
 */
type Build = {
  /**
   * Its files.
   */
  readonly chunks: Chunks;

  /**
   * Whether each file waits at its top level.
   */
  readonly waits: Map<string, boolean>;

  /**
   * The files each one may wait for before the ones importing it run: none for a file that never waits.
   */
  readonly waited: Map<string, ReadonlySet<string>>;

  /**
   * The ids of the modules each one imports.
   */
  readonly imported: Map<string, readonly string[]>;

  /**
   * Whether each module does something by itself.
   */
  readonly active: Map<string, boolean>;
};

/**
 * The builds being written, by their files.
 */
const BUILDS = new WeakMap<Chunks, Build>();

/**
 * Removes from a file of a build the imports it takes nothing from that only make it wait for a file which may be waiting
 * for it.
 *
 * Rolldown writes one for a module exporting what others declare (the entry of a package, the `index.ts` of a folder)
 * that an `import()` loads for some of its exports, when the file loading it holds the module of another export. If that
 * file waits for the `import()` at its top level, each of the two waits for the other, for good: a guard of the first page
 * loading `./shop` left the page empty, without an error, since `bootstrap.ts` waits for the guards, while the dev server,
 * whose modules stay apart, showed it.
 *
 * The import stays when, without it, the file could run before a module it needs: the one defining the element it renders,
 * for one.
 *
 * @param context - The context of the hook, which knows the modules of the build.
 * @param code - The code of the file as Rolldown wrote it, before it is minified.
 * @param chunk - The file.
 * @param chunks - The files of the build.
 * @returns The code, with spaces in place of the imports removed (its source map tells the position of what follows them),
 * and the names of the files they imported.
 */
export function removeLoaderImports(context: ModuleGraph, code: string, chunk: Rolldown.RenderedChunk, chunks: Chunks): { readonly code: string, readonly removed: readonly string[] } {
  const build = BUILDS.get(chunks) ?? { chunks, waits: new Map(), waited: new Map(), imported: new Map(), active: new Map() };
  BUILDS.set(chunks, build);
  const removed: string[] = [];
  let kept = code;
  for (const name of chunk.imports) {
    // Of files importing each other, which one runs first depends on the one loaded first
    if (mayWaitFor(build, name, chunk.fileName) && !collectFiles(chunks, chunks[name].imports).has(name) && !needsAny(context, build, chunk, findPendingModules(build, chunk, name))) {
      const without = removeUnusedImport(kept, chunk.fileName, name);
      if (without !== undefined) {
        kept = without;
        removed.push(name);
      }
    }
  }

  return { code: kept, removed };
}

/**
 * Tells whether a file of a build may wait for another one before those importing it run.
 *
 * @param build - The build.
 * @param name - The name of the file.
 * @param waited - The name of the other one.
 * @returns `true` when the file, or one it imports, waits at its top level, and they load the other one on demand, directly
 * or not.
 */
function mayWaitFor(build: Build, name: string, waited: string): boolean {
  const { chunks } = build;
  return getOrInsertComputed(build.waited, name, () => {
    const files = Array.from(collectFiles(chunks, [name]));
    return collectFiles(chunks, files.some(file => waitsAtTopLevel(build, file)) ? files.flatMap(file => chunks[file]?.dynamicImports ?? []) : [], true);
  }).has(waited);
}

/**
 * Tells whether a file of a build waits for something at the top level of one of its modules.
 *
 * @param build - The build.
 * @param name - The name of the file.
 * @returns `true` with an `await`, or a `for await`, outside of any function: never for a file left out of the build.
 */
function waitsAtTopLevel({ chunks, waits }: Build, name: string): boolean {
  const isWaiting = (node: Node): boolean => isAwaitExpression(node) || (isForOfStatement(node) && !!node.awaitModifier) || (!isFunctionLike(node) && !!forEachChild(node, isWaiting));
  return getOrInsertComputed(waits, name, () => Object.values(chunks[name]?.modules ?? {}).some(({ code }) =>
    // Without an import nor an export `await (…)` is the call of a function
    !!code?.includes('await') && isWaiting(createSourceFile('module.js', `${code}\nexport {};`, ScriptTarget.Latest))));
}

/**
 * Collects the files of a build that some import, directly or not.
 *
 * @param chunks - The files of the build.
 * @param names - The names of the files to start from.
 * @param loaded - Whether what they load on demand counts too.
 * @returns The names of the files, the ones to start from among them.
 */
function collectFiles(chunks: Chunks, names: Iterable<string>, loaded = false): Set<string> {
  const files = new Set(names);
  // They grow while they are read: a set gives the ones added too
  for (const name of files) {
    const { imports = [], dynamicImports = [] } = chunks[name] ?? {};
    imports.concat(loaded ? dynamicImports : []).forEach(imported => files.add(imported));
  }

  return files;
}

/**
 * Removes the import of a file from the code of another one, which reads none of its names.
 *
 * @param code - The code.
 * @param fileName - The name of the file with that code.
 * @param imported - The name of the one imported.
 * @returns The code, with spaces in place of the import, or `undefined` when it reads a name, or has no such import.
 */
function removeUnusedImport(code: string, fileName: string, imported: string): string | undefined {
  const { staticImports } = parseSync('chunk.js', code).module;
  const found = staticImports.find(({ moduleRequest: { value } }) => posix.join(posix.dirname(fileName), value) === imported);
  if (!found) {
    return;
  }

  const blank = (start: number, end: number) => code.slice(0, start) + code.slice(start, end).replace(/./g, ' ') + code.slice(end);
  const minified = minify(code);
  // The minifier knows a name imported from the variables named alike, and leaves out the reading of one nobody uses, but not
  // of one nobody declares, which fails: the code is the same without the names only when it reads none
  return minified !== undefined && minify(blank(found.start + 'import'.length, found.moduleRequest.start)) === minified ? blank(found.start, found.end) : undefined;
}

/**
 * Finds the modules that may have still to run when a file starts without one of its imports.
 *
 * @param build - The build.
 * @param chunk - The file.
 * @param imported - The name of the file it imports.
 * @returns The modules by their ids: `undefined` for one left out of the build.
 */
function findPendingModules(build: Build, { fileName }: Rolldown.RenderedChunk, imported: string): Map<string, Rolldown.RenderedModule | undefined> {
  const { chunks } = build;
  // The imports that stay, its own and theirs, run what they lead to
  const ran = new Set([fileName]);
  for (const name of ran) {
    chunks[name]?.imports.filter(other => !mayWaitFor(build, other, name)).forEach(other => ran.add(other));
  }

  return new Map(Array.from(collectFiles(chunks, [imported])).filter(name => !ran.has(name)).flatMap((name): [string, Rolldown.RenderedModule | undefined][] => {
    const { moduleIds = [name], modules } = chunks[name] ?? {};
    return moduleIds.map(id => [id, modules?.[id]]);
  }));
}

/**
 * Tells whether a file of a build needs some modules: the ones its modules import, directly or not, that do something by
 * themselves.
 *
 * @param context - The context of the hook.
 * @param build - The build.
 * @param chunk - The file.
 * @param modules - The modules by their ids.
 * @returns `true` when it needs one.
 */
function needsAny(context: ModuleGraph, build: Build, { facadeModuleId, moduleIds }: Rolldown.RenderedChunk, modules: ReadonlyMap<string, Rolldown.RenderedModule | undefined>): boolean {
  // The module a file is made for is not among the ones it holds when it only exports what others declare
  const needed = new Set(moduleIds.concat(facadeModuleId ?? []));
  for (const id of needed) {
    if (modules.has(id) && isActive(context, build, id, modules.get(id))) {
      return true;
    }

    getOrInsertComputed(build.imported, id, () => context.getModuleInfo(id)?.importedIds ?? []).forEach(dependency => needed.add(dependency));
  }

  return false;
}

/**
 * Tells whether a module of a build does something by itself: not when it only declares what others read.
 *
 * @param context - The context of the hook.
 * @param build - The build.
 * @param id - The id of the module.
 * @param module - The module, `undefined` when it is left out of the build: what it does is not known.
 * @returns `true` when it does.
 */
function isActive(context: ModuleGraph, { active }: Build, id: string, module: Rolldown.RenderedModule | undefined): boolean {
  return getOrInsertComputed(active, id, () => !module
    // What Vite keeps whatever its code, as a stylesheet, leaves none
    || context.getModuleInfo(id)?.moduleSideEffects === 'no-treeshake'
    // The names of the other modules are not declared in the code of one alone: reading them does nothing
    || (!!module.code && minify(module.code, { treeshake: { unknownGlobalSideEffects: false } }) !== ''));
}

/**
 * Minifies the code of a file or of a module, leaving nothing of what does nothing and nobody reads.
 *
 * @param code - The code.
 * @param compress - The options of the minifier.
 * @returns The code minified, or `undefined` for one the minifier cannot read.
 */
function minify(code: string, compress?: Rolldown.MinifyOptions['compress']): string | undefined {
  const { code: minified, errors } = minifySync('module.js', code, { module: true, compress });
  return errors.length ? undefined : minified;
}
