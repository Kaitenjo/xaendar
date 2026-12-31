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
 * A build, with what was found of its files, by their names.
 */
type Build = {
  /**
   * What knows its modules.
   */
  readonly context: ModuleGraph;

  /**
   * Its files.
   */
  readonly chunks: Chunks;

  /**
   * The ids of the modules of each file that wait at their top level.
   */
  readonly waiting: Map<string, readonly string[]>;

  /**
   * The files an entry leads to without what each file loads on demand.
   */
  readonly others: Map<string, ReadonlySet<string>>;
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
 * @returns The code, with spaces in place of the imports removed: its source map tells the position of what follows them.
 */
export function removeLoaderImports(context: ModuleGraph, code: string, chunk: Rolldown.RenderedChunk, chunks: Chunks): string {
  const build = BUILDS.get(chunks) ?? { context, chunks, waiting: new Map(), others: new Map() };
  BUILDS.set(chunks, build);
  const waiting = chunk.imports.filter(name => mayWait(build, name));
  if (!waiting.length) {
    return code;
  }

  // The minifier, which knows a name imported from the variables named alike, leaves the path of an import nobody reads
  const unused = new Set(readImports(minify(code)).filter(({ entries }) => !entries.length).map(({ moduleRequest }) => moduleRequest.value));
  return readImports(code).reduce((kept, { end, moduleRequest: { value }, start }) => {
    const imported = posix.join(posix.dirname(chunk.fileName), value);
    const removable = unused.has(value) && waiting.includes(imported) && !needsAny(context, chunk, findPendingModules(build, chunk, imported));
    return removable ? kept.slice(0, start) + kept.slice(start, end).replace(/./g, ' ') + kept.slice(end) : kept;
  }, code);
}

/**
 * Reads the imports at the top of a file of a build.
 *
 * @param code - The code of the file.
 * @returns The imports, in the order of the file.
 */
function readImports(code: string): ReturnType<typeof parseSync>['module']['staticImports'] {
  return parseSync('chunk.js', code).module.staticImports;
}

/**
 * Tells whether a file of a build may wait for something before those importing it run.
 *
 * @param build - The build.
 * @param name - The name of the file.
 * @returns `true` when one of its modules, or of the files it imports, waits at its top level.
 */
function mayWait(build: Build, name: string): boolean {
  return Array.from(collectFiles(build.chunks, [name])).some(file => findWaitingModules(build, file).length);
}

/**
 * Finds the modules of a file of a build that wait at their top level.
 *
 * @param build - The build.
 * @param name - The name of the file.
 * @returns The ids of the modules: none for a file left out of the build.
 */
function findWaitingModules({ chunks, waiting }: Build, name: string): readonly string[] {
  return getOrInsertComputed(waiting, name, () => {
    const { moduleIds = [], modules = {} } = chunks[name] ?? {};
    return moduleIds.filter(id => waitsAtTopLevel(modules[id].code ?? ''));
  });
}

/**
 * Finds the modules that may have still to run when a file starts without one of its imports.
 *
 * @param build - The build.
 * @param chunk - The file.
 * @param imported - The name of the file it imports.
 * @returns The code of the modules by their ids.
 */
function findPendingModules(build: Build, { fileName, imports }: Rolldown.RenderedChunk, imported: string): Map<string, string | null> {
  const { chunks, context, others } = build;
  const readModules = (name: string, from = 0): [string, string | null][] => chunks[name].moduleIds.slice(from).map(id => [id, chunks[name].modules[id].code]);
  if (getOrInsertComputed(others, imported, () => collectFiles(chunks, Object.keys(chunks).filter(name => chunks[name].isEntry), name => name !== imported)).has(fileName)) {
    // Its other imports still run what they lead to, but for the ones removed too
    const ran = collectFiles(chunks, imports.filter(name => !mayWait(build, name)));
    return new Map(Array.from(collectFiles(chunks, [imported])).filter(name => chunks[name] && !ran.has(name)).flatMap(name => readModules(name)));
  }

  // Loaded by that file alone, which ran what it imports, then its own modules: up to the one waiting after an import()
  const { moduleIds } = chunks[imported];
  const loading = moduleIds.findIndex(id => context.getModuleInfo(id)?.dynamicallyImportedIds.length);
  const next = moduleIds.findIndex((id, i) => i >= loading && findWaitingModules(build, imported).includes(id));
  return new Map(next === -1 ? [] : readModules(imported, next));
}

/**
 * Collects the files of a build that some import, directly or not.
 *
 * @param chunks - The files of the build.
 * @param names - The names of the files to start from.
 * @param loads - Tells whether what a file loads on demand counts too: by default it does not.
 * @returns The names of the files, the ones to start from among them.
 */
function collectFiles(chunks: Chunks, names: Iterable<string>, loads = (_name: string): boolean => false): Set<string> {
  const files = new Set(names);
  // They grow while they are read: a set gives the ones added too
  for (const name of files) {
    const { imports = [], dynamicImports = [] } = chunks[name] ?? {};
    imports.concat(loads(name) ? dynamicImports : []).forEach(imported => files.add(imported));
  }

  return files;
}

/**
 * Tells whether a module waits for something while it is evaluated.
 *
 * @param code - The code of the module, as the build left it.
 * @returns `true` with an `await`, or a `for await`, outside of any function.
 */
function waitsAtTopLevel(code: string): boolean {
  const waits = (node: Node): boolean => isAwaitExpression(node) || (isForOfStatement(node) && !!node.awaitModifier) || (!isFunctionLike(node) && !!forEachChild(node, waits));
  // Without an import nor an export `await (…)` is the call of a function
  return code.includes('await') && waits(createSourceFile('module.js', `${code}\nexport {};`, ScriptTarget.Latest));
}

/**
 * Tells whether a file of a build needs some modules: the ones its modules import, directly or not, that do something by
 * themselves.
 *
 * @param context - The context of the hook.
 * @param chunk - The file.
 * @param modules - The code of the modules by their ids.
 * @returns `true` when it needs one.
 */
function needsAny(context: ModuleGraph, { facadeModuleId, moduleIds }: Rolldown.RenderedChunk, modules: ReadonlyMap<string, string | null>): boolean {
  // The module a file is made for is not among the ones it holds when it only exports what others declare
  const needed = new Set(moduleIds.concat(facadeModuleId ?? []));
  for (const id of needed) {
    const code = modules.get(id);
    if (code && minify(code)) {
      return true;
    }

    context.getModuleInfo(id)?.importedIds.forEach(dependency => needed.add(dependency));
  }

  return false;
}

/**
 * Minifies the code of a file or of a module, leaving nothing of what does nothing and nobody reads.
 *
 * @param code - The code.
 * @returns The code minified.
 */
function minify(code: string): string {
  return minifySync('module.js', code, { module: true }).code;
}
