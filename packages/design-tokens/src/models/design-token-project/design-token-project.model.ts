import { existsSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import type { DesignTokenProjectOptions } from '../../types/design-token-project-options.type';
import type { DesignTokenWarning } from '../../types/design-token-warning.type';
import type { FileVariables } from '../../types/file-variables.type';
import type { LocatedDeclaration } from '../../types/located-declaration.type';
import type { ProjectVariables } from '../../types/project-variables.type';
import { copyValues } from '../../utils/copy-values/copy-values.utils';
import { readFileVariables } from '../../utils/file-variables/file-variables.utils';
import { resolvePosixPath } from '../../utils/path/path.utils';
import { isVariablesFile, listProjectFiles, readTextFile } from '../../utils/project-files/project-files.utils';
import { resolveStylesheet } from '../../utils/stylesheet-imports/stylesheet-imports.utils';
import { resolveTokenFile } from '../../utils/token-files/token-files.utils';
import { getFileWarnings } from '../../utils/warnings/warnings.utils';

/**
 * The custom properties of a project with design tokens: it reads its stylesheets, templates and scripts, and the
 * stylesheets of the packages they import, and tells which names have no value.
 *
 * The custom properties of a file are read once, and its text is not kept: {@link invalidate} tells the ones that changed.
 * The files of the whole project are read, not the ones a page loaded so far, so that what a component not loaded yet
 * declares is known.
 */
export class DesignTokenProject {
  /**
   * The folder of the project.
   */
  private readonly _dir: string;
  /**
   * The folders which are read, the one of the project first.
   */
  private readonly _folders: ReadonlySet<string>;
  /**
   * The folders and the files which are not read.
   */
  private readonly _exclude: ReadonlySet<string>;
  /**
   * The files of the project, `undefined` until they are listed.
   */
  private _paths: ReadonlySet<string> | undefined;
  /**
   * The custom properties of the files, with the unsaved text they were read from, `undefined` when it was the disk.
   */
  private readonly _files = new Map<string, { readonly unsaved: string | undefined, readonly variables: FileVariables }>();
  /**
   * The stylesheets found so far, by the folder importing them and the path it writes.
   */
  private readonly _imports = new Map<string, string | undefined>();
  /**
   * The custom properties of the project, with the ones of the files they were put together from.
   */
  private _project: { readonly files: ReadonlyMap<string, FileVariables>, readonly variables: ProjectVariables } | undefined;

  /**
   * Creates the project. Nothing is read until it is asked for.
   *
   * @param _options - The folders of the project, its tokens, and how the files open in an editor are read.
   */
  constructor(private readonly _options: DesignTokenProjectOptions) {
    this._dir = resolvePosixPath(_options.dir);
    this._folders = new Set([this._dir, ...(_options.folders ?? []).map(folder => resolvePosixPath(this._dir, folder))]);
    // `build` at the top alone, where SvelteKit and others write a copy: `src/features/build` holds sources
    const builds = Array.from(this._folders, folder => resolvePosixPath(folder, 'build'));
    this._exclude = new Set(builds.concat((_options.exclude ?? []).map(path => resolvePosixPath(this._dir, path))));
  }

  /**
   * The stylesheets of the design tokens that are found, in order, each once.
   */
  public get tokenFiles(): string[] {
    return Array.from(new Set(this._options.tokens.flatMap(token => resolveTokenFile(token, this._dir) ?? [])));
  }

  /**
   * The stylesheets of the design tokens that are not found, as the project lists them.
   */
  public get missingTokens(): string[] {
    return this._options.tokens.filter(token => !resolveTokenFile(token, this._dir));
  }

  /**
   * The files of the project which can hold custom properties.
   */
  public get paths(): ReadonlySet<string> {
    return this._paths ??= new Set(Array.from(this._folders, folder => listProjectFiles(folder, this._exclude)).flat());
  }

  /**
   * The custom properties of the whole project.
   */
  public get variables(): ProjectVariables {
    const files = this._readFiles();
    const { _project } = this;
    if (_project?.files.size === files.size && Array.from(files).every(([path, variables]) => _project.files.get(path) === variables)) {
      return _project.variables;
    }

    const variables = this._mergeFiles(files);
    this._project = { files, variables };
    return variables;
  }

  /**
   * Tells whether the pages load a stylesheet: the project lists it, or another file imports it.
   *
   * @param path - The path of the stylesheet.
   * @returns `true` when they do.
   */
  public loads(path: string): boolean {
    const file = resolvePosixPath(path);
    return this._follow(this.tokenFiles).has(file) || Array.from(this._readFiles()).some(([from, { imports }]) => imports.some(imported => this._resolveImport(imported, from) === file));
  }

  /**
   * Forgets a file which changed, or was created or deleted, or every one.
   *
   * @param path - The path of the file, every one when left out.
   */
  public invalidate(path?: string): void {
    if (path === undefined) {
      this._files.clear();
      this._imports.clear();
      this._paths = undefined;
      return;
    }

    const file = resolvePosixPath(path);
    this._files.delete(file);
    if (isVariablesFile(file) && this._paths?.has(file) !== existsSync(file)) {
      this._imports.clear();
      this._paths = undefined;
    }
  }

  /**
   * Finds the custom properties of a file which most likely do not do what it means (see `getFileWarnings`). The names a file
   * the project does not read declares are not known, and an editor asks about any file open: the one of a build gets none.
   *
   * @param path - The path of the file.
   * @param variables - The custom properties of the project, given by who checks many files: they are put together once.
   * @returns The warnings, none for a file that cannot be read, holds none or is not read with the project.
   */
  public getWarnings(path: string, variables?: ProjectVariables): DesignTokenWarning[] {
    const file = resolvePosixPath(path);
    if (!this.paths.has(file)) {
      // Created since the files were listed: not every editor tells it
      this.invalidate(file);
    }

    // The second look is for the stylesheets of the packages the project imports
    const read = this.paths.has(file) || this._readFiles().has(file) ? this.readFile(file) : undefined;
    return read ? getFileWarnings(read, file, variables ?? this.variables) : [];
  }

  /**
   * Reads the text of a file, the unsaved one when it is open in an editor, else the one on the disk at each call.
   *
   * @param path - The path of the file.
   * @returns The text, `undefined` when it cannot be read.
   */
  public readText(path: string): string | undefined {
    const file = resolvePosixPath(path);
    return this._options.readUnsaved?.(file) ?? readTextFile(file);
  }

  /**
   * Reads the custom properties of a file.
   *
   * @param path - The path of the file.
   * @returns The custom properties, the same object until the file changes, `undefined` when it cannot be read.
   */
  public readFile(path: string): FileVariables | undefined {
    const file = resolvePosixPath(path);
    const unsaved = this._options.readUnsaved?.(file);
    const cached = this._files.get(file);
    if (cached && cached.unsaved === unsaved) {
      return cached.variables;
    }

    const text = unsaved ?? readTextFile(file);
    if (text === undefined) {
      return undefined;
    }

    const variables = copyValues(readFileVariables(text, file));
    this._files.set(file, { unsaved, variables });
    return variables;
  }

  /**
   * Reads the files of the project, and the stylesheets of the packages the tokens name and the files import.
   *
   * @returns The custom properties of each file, by its path.
   */
  private _readFiles(): Map<string, FileVariables> {
    return new Map([...this._follow(this.tokenFiles), ...this._follow(this.paths)]);
  }

  /**
   * Reads some files and the stylesheets they import, at any depth.
   *
   * @param paths - The paths of the files.
   * @returns The custom properties of each file, by its path, in the order of the cascade: a stylesheet comes after the ones
   *   it imports, and where the last of the files loading it puts it.
   */
  private _follow(paths: Iterable<string>): Map<string, FileVariables> {
    const files = new Map<string, FileVariables>();
    // From the last one, whose declarations win, back to the first
    const pending = Array.from(paths);
    while (pending.length) {
      const path = pending.pop()!;
      const variables = files.has(path) ? undefined : this.readFile(path);
      if (variables) {
        files.set(path, variables);
        for (const imported of variables.imports) {
          const found = this._resolveImport(imported, path);
          if (found) {
            pending.push(found);
          }
        }
      }
    }

    return new Map(Array.from(files).reverse());
  }

  /**
   * Finds a stylesheet a file imports.
   *
   * @param path - The path, as written.
   * @param from - The path of the file.
   * @returns The path of the stylesheet, `undefined` when it is not found.
   */
  private _resolveImport(path: string, from: string): string | undefined {
    // A package may give a stylesheet to each language
    const key = `${dirname(from)}\0${extname(from)}\0${path}`;
    if (!this._imports.has(key)) {
      this._imports.set(key, resolveStylesheet(path, from));
    }

    return this._imports.get(key);
  }

  /**
   * Puts together the custom properties of the files.
   *
   * @param files - The custom properties of each file, by its path.
   * @returns The ones of the project.
   */
  private _mergeFiles(files: ReadonlyMap<string, FileVariables>): ProjectVariables {
    const all = Array.from(files.values());
    const uses = all.flatMap(file => file.uses);
    return {
      tokens: collectDeclarations(this._follow(this.tokenFiles)),
      declarations: collectDeclarations(files),
      registered: new Map(all.flatMap(({ registered }) => Array.from(registered))),
      named: new Set(all.flatMap(({ named, known }) => named.map(({ name }) => name).concat(known))),
      prefixes: listPrefixes(all.flatMap(({ prefixes }) => prefixes)),
      read: new Set(uses.map(({ name }) => name).concat(all.flatMap(({ reads }) => reads))),
      required: new Set(uses.filter(({ fallback }) => !fallback).map(({ name }) => name))
    };
  }
}

/**
 * Collects the declarations of some files, by the name they declare.
 *
 * @param files - The custom properties of each file, by its path.
 * @returns The declarations, with the file holding each one.
 */
function collectDeclarations(files: ReadonlyMap<string, FileVariables>): Map<string, LocatedDeclaration[]> {
  const collected = new Map<string, LocatedDeclaration[]>();
  for (const [path, { declarations }] of files) {
    for (const declaration of declarations) {
      const located = { ...declaration, path };
      const others = collected.get(declaration.name);
      if (others) {
        others.push(located);
      } else {
        collected.set(declaration.name, [located]);
      }
    }
  }

  return collected;
}

/**
 * Sorts the beginnings of some names, leaving out the ones starting with another, which tell nothing more.
 *
 * @param prefixes - The beginnings.
 * @returns The ones kept.
 */
function listPrefixes(prefixes: readonly string[]): string[] {
  const kept = new Array<string>();
  for (const prefix of prefixes.toSorted()) {
    if (!kept.length || !prefix.startsWith(kept.at(-1)!)) {
      kept.push(prefix);
    }
  }

  return kept;
}
