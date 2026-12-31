import { statSync } from 'node:fs';
import { posix } from 'node:path';
import { type CompilerOptions, ModuleKind, ModuleResolutionKind, resolveModuleName, sys } from 'typescript';
import { readDocumentOverlay } from '../../language-service/language-service';
import type { ResolvedModule } from '../../types/resolved-module.type';
import { normalizeFileName, resolvePosixPath, toPosixPath } from '../path/path.utils';

/**
 * How the paths that are not relative are resolved when the project has no options: as a bundler does, reading the
 * `exports` of the packages.
 */
const DEFAULT_COMPILER_OPTIONS: CompilerOptions = { module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler };

/**
 * A file of declarations, which holds no code to import.
 */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * Resolves the path of an `@import` to the module it leads to. A relative path (`./button.component`) is resolved
 * against the directory of the template, first as {@link resolveRelativePath} does, with no extension whatever the options
 * of the project say. Any other one, the name of a package (`@scope/pkg`), an alias of the project (`paths`, `baseUrl`) or
 * the extension of the JavaScript a file becomes (`./format.mjs` for `format.mts`), as the TypeScript files of the project
 * resolve it.
 *
 * @param baseDir - The directory of the template.
 * @param modulePath - The path, as written in the `@import`.
 * @param compilerOptions - The options of the project, which drive how the other paths are resolved.
 * @returns The module, `undefined` if the path leads to no file.
 */
export function resolveModule(baseDir: string, modulePath: string, compilerOptions = DEFAULT_COMPILER_OPTIONS): ResolvedModule | undefined {
  const isRelative = modulePath.startsWith('.');
  const relativeFileName = isRelative && resolveRelativePath(baseDir, modulePath);
  if (relativeFileName) {
    return { fileName: relativeFileName, external: false };
  }

  const { resolvedModule } = resolveModuleName(modulePath, resolvePosixPath(baseDir, '__template__.ts'), compilerOptions, { ...sys, fileExists: fileName => isOpen(fileName) || sys.fileExists(fileName) });
  if (!resolvedModule) {
    return undefined;
  }

  const { resolvedFileName, isExternalLibraryImport } = resolvedModule;
  const isDeclarationFile = DECLARATION_FILE.test(resolvedFileName);
  // The generated code imports the file a relative path leads to: one of declarations is not the module
  if (isRelative && isDeclarationFile) {
    return undefined;
  }

  // The package of a library of the workspace, which `paths` leads to, is one TypeScript does not tell external
  return { fileName: toPosixPath(resolvedFileName), external: !isRelative && (isDeclarationFile || !!isExternalLibraryImport) };
}

/**
 * Resolves the path of an `@import` to the file declaring the module it leads to (see {@link resolveModule}).
 *
 * @param baseDir - The directory of the template.
 * @param modulePath - The path, as written in the `@import`.
 * @param compilerOptions - The options of the project (see {@link resolveModule}).
 * @returns The path of the file, in posix format, `undefined` if the path leads to no file.
 */
export function resolveModulePath(baseDir: string, modulePath: string, compilerOptions?: CompilerOptions): string | undefined {
  return resolveModule(baseDir, modulePath, compilerOptions)?.fileName;
}

/**
 * Writes the path to import a TypeScript file from a directory, the inverse of {@link resolveModulePath}: relative to
 * the directory, with forward slashes and without the `.ts` extension.
 *
 * @example
 * toModulePath('/src/pages', '/src/ui/button.ts');  // '../ui/button'
 * toModulePath('/src', '/src/button.ts');           // './button'
 *
 * @param baseDir - The directory the path is relative to.
 * @param fileName - The path of the file to import.
 * @returns The path, to write in an `@import`.
 */
export function toModulePath(baseDir: string, fileName: string): string {
  const path = posix.relative(normalizeFileName(baseDir), normalizeFileName(fileName)).replace(/\.ts$/, '');
  // A name can start with a dot (`.shared/button`): only `../` makes the path relative already
  return path.startsWith('../') ? path : `./${path}`;
}

/**
 * Resolves a relative path to a file: the path itself, the path with the `.ts` extension, or the `index.ts` of the
 * directory. A directory is no candidate: `./button` leads to `button/index.ts`, not to the folder `button`.
 *
 * @param baseDir - The directory the path is relative to.
 * @param modulePath - The relative path.
 * @returns The path of the file, in posix format, `undefined` if none exists.
 */
function resolveRelativePath(baseDir: string, modulePath: string): string | undefined {
  const resolvedPath = resolvePosixPath(baseDir, modulePath);
  const candidates = [resolvedPath, `${resolvedPath}.ts`, `${resolvedPath}/index.ts`];
  return candidates.find(candidate => isOpen(candidate) || statSync(candidate, { throwIfNoEntry: false })?.isFile());
}

/**
 * Tells whether a file is open in an editor: it can be imported even when it is not on disk (deleted while its text is not
 * saved), as the LanguageService of the project reads it.
 *
 * @param fileName - The path of the file.
 * @returns `true` if it is open.
 */
function isOpen(fileName: string): boolean {
  return readDocumentOverlay(fileName) !== undefined;
}
