import { getOrInsertComputed } from '@xaendar/common';
import { posix } from 'node:path';
import { minifySync, parseSync, type Rolldown } from 'vite';

/**
 * The files of a build by their names, the ones they have until their content is known.
 */
type Chunks = Readonly<Record<string, Rolldown.RenderedChunk>>;

/**
 * What {@link removeUnneededImports} reads of the context of a hook of the build.
 */
type ModuleGraph = Pick<Rolldown.PluginContext, 'getModuleInfo'>;

/**
 * What is known of the modules of a build, read once for all its files.
 */
type Build = {
  /**
   * Whether one waits at its top level.
   */
  readonly isWaiting: boolean;

  /**
   * The ids of the ones each imports, by its own: none for the ones Rolldown adds, which the graph does not know.
   */
  readonly importedIds: Map<string, readonly string[] | undefined>;
};

/**
 * The builds being written, by their files.
 */
const BUILDS = new WeakMap<Chunks, Build>();

/**
 * Removes from the file of a module the imports of the files that module does not need.
 *
 * Rolldown writes them for a module exporting what others declare (the entry of a package, the `index.ts` of a folder):
 * loaded by an `import()` for some of its exports, its file imports the ones holding the others too, and runs them. A guard
 * of the first page loading `./shop` left the page empty, without an error, when `bootstrap.ts` used another part of that
 * folder: it waits for the guards, and the file of the folder for it. The root component, loaded by `bootstrap.ts` after a
 * configuration read through such a file, ran before it.
 *
 * A file holds the modules the same pages and `import()`s need: one with a module that this one does not import, directly
 * or not, has nothing for it, and neither has a file importing a module of that one (the file of a module is judged by that
 * module alone). This is true only where a module of the build waits at its top level, as `main.ts` does: in the other builds
 * Rolldown joins the small files to different ones. Those are left alone, and there no file can wait for another forever.
 *
 * @param graph - The context of the hook, which knows the modules of the build.
 * @param code - The code of the file as Rolldown wrote it, before it is minified.
 * @param chunk - The file.
 * @param chunks - The files of the build.
 * @param hasGroups - Whether the configuration of the build puts modules together by itself: a file made for no module may
 * then hold any of them, and stays imported.
 * @returns The code, with spaces in place of the imports removed (its source map tells the position of what follows them),
 * and the names of the files they imported.
 */
export function removeUnneededImports(graph: ModuleGraph, code: string, chunk: Rolldown.RenderedChunk, chunks: Chunks, hasGroups: boolean): { readonly code: string, readonly removed: readonly string[] } {
  const { importedIds, isWaiting } = BUILDS.get(chunks) ?? createBuild(chunks);
  const unneeded = isWaiting ? findUnneededFiles(graph, importedIds, chunk, chunks, hasGroups) : [];
  if (!unneeded.length) {
    return { code, removed: [] };
  }

  const imports = parseSync('chunk.js', code).module.staticImports
    .map(({ end, entries, moduleRequest: { value }, start }) => ({ end, entries, file: posix.join(posix.dirname(chunk.fileName), value), start }))
    // One taking no name runs a file for what it does
    .filter(({ entries, file }) => entries.length && unneeded.includes(file));
  const shortened = shorten(code);
  // With other names in them (`{ a }` becomes `{ a as a_unread }`) the code shortened is the same only when it reads none
  const areUnread = (found: typeof imports) => shorten(found.flatMap(({ entries }) => entries).reduceRight((text, { importName, localName: { value, start, end } }) => `${text.slice(0, end)}${importName.kind === 'Name' && importName.start === start ? ` as ${value}` : ''}_unread${text.slice(end)}`, code)) === shortened;
  // It may read a helper of Rolldown from a file it has no other need of: the others are then found one by one
  const unread = !shortened ? [] : areUnread(imports) ? imports : imports.filter(({ file }) => areUnread(imports.filter(other => other.file === file)));

  return {
    code: unread.reduce((text, { start, end }) => text.slice(0, start) + text.slice(start, end).replace(/./g, ' ') + text.slice(end), code),
    removed: unread.map(({ file }) => file)
  };
}

/**
 * Creates a build, and keeps it for its other files.
 *
 * @param chunks - Its files.
 * @returns The build.
 */
function createBuild(chunks: Chunks): Build {
  // Inside a function that is not async, what waits at the top level is an error, as is the import of a package left out of the
  // build
  const isWaiting = Object.values(chunks).some(({ modules }) => Object.values(modules).some(({ code }) => !!code?.includes('await') && parseSync('module.js', `() => {${code}\n}`, { sourceType: 'module', showSemanticErrors: true }).errors.some(({ message }) => message.includes('await'))));
  const build: Build = { importedIds: new Map, isWaiting };
  BUILDS.set(chunks, build);
  return build;
}

/**
 * Finds the files that the one of a module imports and has no need of.
 *
 * @param graph - The modules of the build.
 * @param importedIds - What was read of them, by their ids.
 * @param chunk - The file.
 * @param chunks - The files of the build.
 * @param hasGroups - Whether a file made for no module may hold any of them.
 * @returns The names of the files: none for a file made for no module.
 */
function findUnneededFiles(graph: ModuleGraph, importedIds: Build['importedIds'], { facadeModuleId, imports }: Rolldown.RenderedChunk, chunks: Chunks, hasGroups: boolean): readonly string[] {
  if (!facadeModuleId) {
    return [];
  }

  const readImports = (id: string) => getOrInsertComputed(importedIds, id, () => graph.getModuleInfo(id)?.importedIds);
  // Both sets grow while they are read: it gives the values added too
  const needed = new Set([facadeModuleId]);
  for (const id of needed) {
    readImports(id)?.forEach(imported => needed.add(imported));
  }

  return imports.filter(name => {
    const files = new Set([name]);
    for (const file of files) {
      // The packages left out of the build have no file
      const { facadeModuleId: owner = null, imports: others = [], moduleIds = [] } = chunks[file] ?? {};
      // The module with the helpers of Rolldown, which the graph does not know, goes beside any other: another file may import
      // this one for a helper alone
      if (file !== name && moduleIds.some(id => !readImports(id))) {
        continue;
      }

      // The file of a module holds what that one alone needs, and its imports are judged for that one
      const held = owner ? [owner] : hasGroups ? [] : moduleIds;
      if (held.some(id => !needed.has(id) && readImports(id))) {
        return true;
      }

      if (!owner && !hasGroups) {
        others.forEach(other => files.add(other));
      }
    }

    return false;
  });
}

/**
 * Shortens the names of the code of a file, leaving all it does.
 *
 * @param code - The code.
 * @returns The code minified: nothing for one the minifier cannot read.
 */
function shorten(code: string): string {
  return minifySync('chunk.js', code, { module: true, compress: false }).code;
}
