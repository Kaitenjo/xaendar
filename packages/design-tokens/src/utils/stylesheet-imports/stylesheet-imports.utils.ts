import { existsSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { resolvePosixPath } from '../path/path.utils';
import { isStylesheet, readTextFile } from '../project-files/project-files.utils';

/**
 * How a preprocessor lets the end of the path of a stylesheet be left out.
 */
const ENDINGS = ['', '.css', '.scss', '.sass', '.less', '.styl', '/_index.scss', '/index.scss', '/_index.sass', '/index.sass', '/index.styl'];

/**
 * The name of a package at the start of a path, and the rest of it: anything, lines too, as in an import being written whose
 * quotes are not closed yet.
 */
const PACKAGE = /^((?:@[^/]+\/)?[^/]+)(.*)$/s;

/**
 * The names a package gives its stylesheets with, in `exports` (as a condition) and in its `package.json` (as a field), in the
 * order the file importing them wants them.
 */
const STYLE_NAMES = ['style', 'sass', 'less'];

/**
 * The conditions of `exports` met whichever tool reads them. Any may lead to a script, which is left aside.
 */
const CONDITIONS = ['import', 'module', 'browser', 'development', 'production', 'require', 'node', 'default'];

/**
 * Finds a stylesheet a file imports, as Vite, Sass, Less and Stylus do: a file beside it, else one of a package, its
 * extension and the underscore of a Sass partial left out or not.
 *
 * @param path - The path, as written.
 * @param from - The path of the file importing it.
 * @returns The path of the stylesheet, `undefined` when it is not found: one of another site, a module of Sass, an alias, a
 *   script.
 */
export function resolveStylesheet(path: string, from: string): string | undefined {
  // An import made only for its URL or its text (`tokens.css?inline`), and the mark some tools ask for before a package
  const name = path.replace(/\?[^]*$/, '').replace(/^~/, '');
  if (/^(?:[a-z]+:|\/\/)/i.test(name)) {
    return undefined;
  }

  const beside = findStylesheet(resolvePosixPath(dirname(from), name));
  // `@use 'util'` is no module of Node
  if (beside || /^(?:[./]|$)/.test(name) || isBuiltin(name)) {
    return beside;
  }

  const { resolve } = createRequire(from);
  // Most of the ones looked in, one for each folder above the file, are not there
  const folders = resolve.paths(name)!.filter(folder => existsSync(folder));
  const language = { '.scss': 'sass', '.sass': 'sass', '.less': 'less' }[extname(from)];
  const names = language ? [language, ...STYLE_NAMES.filter(other => other !== language)] : STYLE_NAMES;
  for (const folder of folders) {
    const found = findDeclaredStylesheet(folder, name, names);
    if (found) {
      return found;
    }
  }

  try {
    // The `main` of a package made of one stylesheet, or a package Node finds elsewhere (Yarn Plug'n'Play)
    const found = canResolve(name, resolve.paths(name)!) && resolve(name);
    if (found && isStylesheet(found)) {
      return resolvePosixPath(found);
    }
  } catch {
    // The package does not export the path, or its extension is left out
  }

  for (const folder of folders) {
    const found = findStylesheet(resolvePosixPath(folder, name));
    if (found) {
      return found;
    }
  }

  return undefined;
}

/**
 * Tells whether Node may look for a package: it reads whole each `package.json` it meets, the one of the project included,
 * even a link to a device, which never ends (see {@link readTextFile}).
 *
 * @param name - The path, the name of the package first.
 * @param folders - The `node_modules` Node looks in, one beside each folder above the file.
 * @returns `false` when one of them is there and is no file to read.
 */
function canResolve(name: string, folders: readonly string[]): boolean {
  const [, id] = PACKAGE.exec(name)!;
  return folders.every(folder => ['..', id, name].every(path => {
    const manifest = join(folder, path, 'package.json');
    return !existsSync(manifest) || !!readTextFile(manifest);
  }));
}

/**
 * Finds the stylesheet the `package.json` of a package gives for a path, under the names the tools of the stylesheets read and
 * Node does not: the conditions of `exports`, else the field of the package itself.
 *
 * @param folder - The `node_modules` holding the package.
 * @param name - The path, the name of the package first.
 * @param names - The names of {@link STYLE_NAMES}, in order.
 * @returns The path of the stylesheet, `undefined` when it gives none.
 */
function findDeclaredStylesheet(folder: string, name: string, names: readonly string[]): string | undefined {
  const [, id, rest] = PACKAGE.exec(name)!;
  let manifest: Readonly<Record<string, unknown>>;
  try {
    manifest = Object(JSON.parse(readTextFile(join(folder, id, 'package.json')) ?? ''));
  } catch {
    // Not installed in this folder, or a file never read
    return undefined;
  }

  const declared = names.flatMap(style => listExported(manifest['exports'], `.${rest}`, new Set([style, ...CONDITIONS])));
  if (!rest) {
    declared.push(...names.flatMap(style => listTargets(manifest[style], new Set())));
  }

  for (const target of declared) {
    const found = findStylesheet(resolvePosixPath(folder, id, target));
    if (found) {
      return found;
    }
  }

  return undefined;
}

/**
 * Lists the files the `exports` of a package give for a path.
 *
 * @param exports - The `exports`.
 * @param path - The path, from the package (`.`, `./tokens.css`).
 * @param conditions - The conditions met.
 * @returns The files, relative to the package, in the order they are written.
 */
function listExported(exports: unknown, path: string, conditions: ReadonlySet<string>): string[] {
  const entries = Object.entries(Object(exports));
  // What is exported may be written without its path when it is the package alone
  if (!entries.some(([key]) => key.startsWith('.'))) {
    return path === '.' ? listTargets(exports, conditions) : [];
  }

  const exact = entries.find(([key]) => key === path);
  if (exact) {
    return listTargets(exact[1], conditions);
  }

  // The longest one is the closest to the path
  for (const [key, target] of entries.sort(([a], [b]) => b.length - a.length)) {
    const [start, end] = key.split('*');
    if (end !== undefined && path.length >= key.length && path.startsWith(start) && path.endsWith(end)) {
      const matched = path.slice(start.length, path.length - end.length);
      return listTargets(target, conditions).map(file => file.replaceAll('*', () => matched));
    }
  }

  return [];
}

/**
 * Lists the files a value of `exports` gives: one, the first of a list, or one for each condition.
 *
 * @param target - The value.
 * @param conditions - The conditions met.
 * @returns The files, in the order they are written.
 */
function listTargets(target: unknown, conditions: ReadonlySet<string>): string[] {
  if (typeof target === 'string') {
    return [target];
  }

  return Object.entries(Object(target)).flatMap(([key, value]) => Array.isArray(target) || conditions.has(key) ? listTargets(value, conditions) : []);
}

/**
 * Finds a stylesheet by a path whose end may be left out.
 *
 * @param path - The path, absolute.
 * @returns The path of the file, `undefined` when there is none.
 */
function findStylesheet(path: string): string | undefined {
  const candidates = [path, join(dirname(path), `_${basename(path)}`)].flatMap(start => ENDINGS.map(ending => start + ending));
  const found = candidates.find(candidate => isStylesheet(candidate) && isFile(candidate));
  return found && resolvePosixPath(found);
}

/**
 * Tells whether a path leads to a file.
 *
 * @param path - The path.
 * @returns `true` when it does, `false` also when the system refuses it: too long, in a folder of another user.
 */
function isFile(path: string): boolean {
  try {
    return !!statSync(path, { throwIfNoEntry: false })?.isFile();
  } catch {
    return false;
  }
}
