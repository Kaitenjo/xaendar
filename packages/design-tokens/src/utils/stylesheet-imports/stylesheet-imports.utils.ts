import { statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { resolvePosixPath } from '../path/path.utils';

/**
 * How a preprocessor lets the end of the path of a stylesheet be left out.
 */
const ENDINGS = ['', '.css', '.scss', '.sass', '.less', '/_index.scss', '/index.scss'];

/**
 * Finds a stylesheet a file imports, as Vite, Sass and Less do: a file beside it, else one of a package, its extension and the
 * underscore of a Sass partial left out or not.
 *
 * @param path - The path, as written.
 * @param from - The path of the file importing it.
 * @returns The path of the stylesheet, `undefined` when it is not found: one of another site, a module of Sass, an alias.
 */
export function resolveStylesheet(path: string, from: string): string | undefined {
  // An import made only for its URL or its text (`tokens.css?inline`), and the mark some tools ask for before a package
  const name = path.replace(/\?.*$/, '').replace(/^~/, '');
  if (/^(?:[a-z]+:|\/\/)/i.test(name)) {
    return undefined;
  }

  const beside = findStylesheet(resolvePosixPath(dirname(from), name));
  // `@use 'util'` is no module of Node
  if (beside || /^[./]/.test(name) || isBuiltin(name)) {
    return beside;
  }

  const { resolve } = createRequire(from);
  try {
    return resolvePosixPath(resolve(name));
  } catch {
    // The package does not export the path, or its extension is left out
    for (const folder of resolve.paths(name)!) {
      const found = findStylesheet(resolvePosixPath(folder, name));
      if (found) {
        return found;
      }
    }

    return undefined;
  }
}

/**
 * Finds a stylesheet by a path whose end may be left out.
 *
 * @param path - The path, absolute.
 * @returns The path of the file, `undefined` when there is none.
 */
function findStylesheet(path: string): string | undefined {
  const candidates = [path, join(dirname(path), `_${basename(path)}`)].flatMap(start => ENDINGS.map(ending => start + ending));
  const found = candidates.find(candidate => statSync(candidate, { throwIfNoEntry: false })?.isFile());
  return found && resolvePosixPath(found);
}
