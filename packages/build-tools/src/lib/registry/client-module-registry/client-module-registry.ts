import type { Rolldown } from 'vite';

/**
 * The URLs of the files of the build of the browser each module needs, by the absolute path of the module: the chunk
 * holding it, then the chunks that one imports. Without the modules whose files the page loads by itself.
 */
const moduleFiles = new Map<string, readonly string[]>();

/**
 * An absolute URL, or an absolute path: what a page at any path can preload.
 */
const ABSOLUTE_URL = /^(?:\/|[a-z][a-z\d+.-]*:)/i;

/**
 * Registers the files of a build of the browser, in place of the ones of the build before it (the one of another
 * locale), for the build of the server following it in the same process: a component compiled for the server names the
 * files the browser needs to hydrate it (see {@link getClientModuleFiles}).
 *
 * The files the entries of the build import statically are left out, since the page loads them, and so is a module
 * leaving no code in the bundle, as the one of a static component. When the files the page
 * loads import one module dynamically (`import('./bootstrap')`, once the polyfills ran), every other one is reached through
 * it, so all of them need it too. Nothing is registered under a relative `base`
 * (`./`), whose URLs depend on the path of the page.
 *
 * @param bundle - The files of the build.
 * @param base - The `base` of the build.
 */
export function registerClientModules(bundle: Rolldown.OutputBundle, base: string): void {
  moduleFiles.clear();
  if (!ABSOLUTE_URL.test(base)) {
    return;
  }

  const chunks = Object.values(bundle).filter(file => file.type === 'chunk');
  const loaded = new Set<string>();
  for (const chunk of chunks) {
    chunk.isEntry && collectFiles(bundle, chunk.fileName, loaded);
  }

  const imported = new Set(chunks.filter(chunk => loaded.has(chunk.fileName)).flatMap(chunk => chunk.dynamicImports));
  const [start] = imported;

  for (const chunk of chunks) {
    if (loaded.has(chunk.fileName)) {
      continue;
    }

    const needed = imported.size === 1 ? collectFiles(bundle, start, new Set()) : new Set<string>();
    const files = [...collectFiles(bundle, chunk.fileName, needed)].filter(file => !loaded.has(file)).map(file => `${base}${file}`);
    for (const [id, { code }] of Object.entries(chunk.modules)) {
      code && moduleFiles.set(id, files);
    }
  }
}

/**
 * Returns the URLs of the files the browser needs to run a module, the ones a page rendering its component preloads.
 *
 * @param path - The absolute path of the module.
 * @returns The URLs, `undefined` for a module the page loads by itself, one the build of the browser does not hold, and
 *   when no build of the browser ran before, as in the dev server.
 */
export function getClientModuleFiles(path: string): readonly string[] | undefined {
  return moduleFiles.get(path);
}

/**
 * Collects a chunk and the ones it imports statically, directly or not.
 *
 * @param bundle - The files of the build.
 * @param fileName - The name of the chunk.
 * @param files - The names collected so far, which the ones of the chunk are added to.
 * @returns The names.
 */
function collectFiles(bundle: Rolldown.OutputBundle, fileName: string, files: Set<string>): Set<string> {
  const file = bundle[fileName];
  // An import of the build left out of it (`external`) is no file of it
  if (file?.type === 'chunk' && !files.has(fileName)) {
    files.add(fileName);
    file.imports.forEach(imported => collectFiles(bundle, imported, files));
  }

  return files;
}
