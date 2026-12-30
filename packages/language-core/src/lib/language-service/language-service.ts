import { getOrInsertComputed } from '@xaendar/common';
import { statSync } from 'node:fs';
import { CompilerHost, CompilerOptions, createDocumentRegistry, createLanguageService, createModuleResolutionCache, DocumentRegistry, getDefaultLibFilePath, getModeForUsageLocation, IScriptSnapshot, LanguageService, LanguageServiceHost, ModuleResolutionCache, ModuleResolutionHost, resolveModuleName, ResolvedModuleWithFailedLookupLocations, ResolvedProjectReference, ScriptSnapshot, SourceFile, StringLiteralLike, sys } from 'typescript';
import type { DiskReads } from '../types/disk-reads.type';
import type { VirtualFileEntry } from '../types/virtual-file-entry.type';
import { getDiskReads } from '../utils/disk-reads/disk-reads.utils';
import { normalizeFileName } from '../utils/path/path.utils';

/**
 * language-service.ts
 *
 * Manages, for every TypeScript project (one per `tsconfig.json`), a
 * `ProjectLanguageService` holding:
 * - a map of "virtual files" (the TS shims generated from the DSL AST),
 *   each versioned so the LanguageService can tell when to re-check them
 * - a persistent ts.LanguageService that sees both the real files on disk
 *   and the virtual shim files
 * - dispose/reinitialization when compilerOptions change mid-session
 * - cleanup helpers for virtual files whose source DSL file has disappeared
 *
 * The functions exported at module level work on the default instance, shared by
 * the build tools (the Vite plugin's `transform` hook and anywhere else in the
 * pipeline that needs to query diagnostics). An editor, which may open files of
 * several projects at once, gets one instance per `tsconfig.json` through
 * `getProjectLanguageService`, so that the projects don't recreate each other's LanguageService.
 *
 * The documents open in an editor are shared by every instance (see `setDocumentOverlay`):
 * their unsaved text is read in place of the file on disk.
 */

/**
 * The unsaved text of the documents open in an editor, keyed by their normalized path (see `normalizeFileName`).
 */
const documentOverlays = new Map<string, VirtualFileEntry>();

/**
 * The last version given to a virtual file or a document overlay. Shared and only growing, so that an entry removed then
 * added again with another text never gets back a version TypeScript keeps the old text of. Removing an entry takes one
 * too, and so does a virtual file written back, so that it tells whether any of them changed (see `getProjectVersion` of
 * the host).
 */
let lastEntryVersion = 0;

/**
 * The instances created for the TypeScript projects, keyed by the normalized path of their `tsconfig.json`.
 */
const projectLanguageServices = new Map<string, ProjectLanguageService>();

/**
 * The files of a project given none: always the same array, which tells that they did not change.
 */
const NO_FILES: readonly string[] = [];

/**
 * The extension of a module TypeScript found without types.
 */
const JAVASCRIPT_EXTENSION = /^\.[cm]?jsx?$/;

/**
 * The files parsed for every instance (see {@link getDocumentRegistry}), `undefined` until a LanguageService is created.
 */
let documentRegistry: DocumentRegistry | undefined;

/**
 * The LanguageService of a TypeScript project, together with the virtual files and the real files it sees.
 */
export class ProjectLanguageService {
  /**
   * Generated TS shims, keyed by the absolute path of the virtual file.
   */
  private readonly _virtualFiles = new Map<string, VirtualFileEntry>();
  /**
   * The shims removed, keyed by the absolute path of the virtual file: one written again with the same text (a component
   * compiled again, in the build of another language too) takes back its version, so that TypeScript keeps what it
   * checked. They are forgotten once TypeScript builds a Program without them, which keeps nothing of what it checked.
   */
  private readonly _removedVirtualFiles = new Map<string, VirtualFileEntry>();
  /**
   * Synthetic versions for real files, used to invalidate the LanguageService's
   * internal snapshot cache when a source file changes on disk (mtime-based), as read by the request being answered, or
   * while the real files are cached (see {@link cacheRealFiles}).
   */
  private readonly _realFileVersions = new Map<string, string>();
  /**
   * The last version read of each real file, given to one that cannot be read any more.
   */
  private readonly _lastRealFileVersions = new Map<string, string>();
  /**
   * Whether each real file exists, by its normalized path, as read with its version.
   */
  private readonly _realFileExistence = new Map<string, boolean>();
  /**
   * Whether each directory exists, by its normalized path, as read with the versions.
   */
  private readonly _directoryExistence = new Map<string, boolean>();
  /**
   * Whether the versions and the existence of the real files and of the directories are read from the disk once, then
   * kept until a change of the files is reported (see {@link cacheRealFiles}, {@link invalidateRealFiles}).
   */
  private _cachesRealFiles = false;
  /**
   * The request that read what is known of the real files (see {@link _readAgain}), unless they are cached.
   */
  private _diskReads: DiskReads | undefined;
  /**
   * Grows whenever what the host tells of the project may have changed, but the virtual files and the open documents,
   * which {@link lastEntryVersion} counts: while neither does, the LanguageService keeps its Program without asking the
   * version of every file.
   */
  private _version = 0;
  /**
   * The cache of the module resolutions every Program of the LanguageService shares while the real files are cached
   * (see {@link cacheRealFiles}), until a change of the files is reported: `undefined` until a module is resolved.
   */
  private _moduleResolutionCache: ModuleResolutionCache | undefined;
  /**
   * The files importing a module found nowhere or without types, by their normalized path, as resolved while the real
   * files are cached: a change of the files may be what they wait for.
   */
  private readonly _unresolvedImporters = new Set<string>();
  /**
   * The suffix of the version of each file that was among the {@link _unresolvedImporters} when a change of the files was
   * reported, by its normalized path.
   */
  private readonly _importVersions = new Map<string, number>();
  /**
   * Whether the imports of every file are resolved again by the next Program (see {@link resolveModulesAgain}), then by
   * the one being built.
   */
  private _resolvesModulesAgain: 'next' | 'now' | undefined;
  /**
   * Real project files known to the Program, populated as the components are
   * processed (see `registerRealFile`).
   */
  private readonly _realFiles = new Set<string>();
  /**
   * Project files matched by the tsconfig's `files`/`include`/`exclude`, set on
   * every `getLanguageService()` call. They are part of the Program so that
   * ambient declarations not reachable through imports (e.g. a `globals.d.ts`
   * declaring the global `Signal` namespace) are visible to the shims.
   */
  private _projectFileNames = NO_FILES;
  /**
   * The LanguageService, lazily created on first use by `getLanguageService()` and torn down by `dispose()`.
   */
  private _languageService: LanguageService | undefined;
  /**
   * The compilerOptions of the last `getLanguageService()` call, read by the host of the LanguageService, which builds
   * its next Program with them when they change.
   */
  private _compilerOptions: CompilerOptions | undefined;

  /**
   * Returns the LanguageService, creating it on first use. When the given compilerOptions differ from the last ones
   * (a tsconfig changed while the dev server or the editor runs) the same LanguageService builds its next Program with
   * them, its module resolutions read again: the analyses made before, which hold it, keep working.
   *
   * @param compilerOptions - The compilerOptions loaded from the project tsconfig.
   * @param fileNames - The project files loaded from the project tsconfig (see
   *   `loadTsConfig`). Changing them does not recreate the LanguageService: the
   *   host reads the root file names lazily.
   * @returns The LanguageService of the project.
   */
  public getLanguageService(compilerOptions: CompilerOptions, fileNames = NO_FILES): LanguageService {
    if (this._compilerOptions !== compilerOptions) {
      if (this._compilerOptions && JSON.stringify(this._compilerOptions) !== JSON.stringify(compilerOptions)) {
        // The modules resolve differently under other options (e.g. `paths`)
        this._moduleResolutionCache = undefined;
      }

      this._compilerOptions = compilerOptions;
      this._version++;
    }

    if (this._projectFileNames !== fileNames) {
      this._projectFileNames = fileNames;
      this._version++;
    }

    this._languageService ??= createLanguageService(this._createHost(), getDocumentRegistry());
    return this._languageService;
  }

  /**
   * Disposes the LanguageService and clears all associated state
   * (virtual files, real file version cache, known root files). Call this
   * when the server or the editor session closes, to avoid leaking a stale instance.
   */
  public dispose(): void {
    this._languageService?.dispose();
    this._languageService = undefined;
    this._compilerOptions = undefined;
    this._projectFileNames = NO_FILES;
    this._virtualFiles.clear();
    this._removedVirtualFiles.clear();
    this._realFiles.clear();
    this.invalidateRealFiles();
    this._importVersions.clear();
  }

  /**
   * Reads the versions and the existence of the real files and of the directories from the disk once, keeping them until
   * a change of the files is reported with {@link invalidateRealFiles}: for a caller told of every change of the files it
   * depends on, as the build tools are by the watcher of Vite (nothing changes during a build). After any change
   * reported, every file is read again, so that the files no watcher reports, as a package installed meanwhile, are
   * read again too. The modules are resolved once too, the Programs sharing the cache of the resolutions, which TypeScript
   * otherwise creates for every Program. The setting outlives {@link dispose}; a LanguageService created before is
   * created again, with the resolutions cached.
   *
   * N.B. Deliberate, for speed: the LanguageService asks the version of every file of the Program after every change, once
   * per component served by the dev server, TypeScript probes the files and the directories of every module it resolves,
   * and every new Program resolved every module again. Read from the disk each time, they took millions of `stat` calls
   * in the build of the site, a fifth of its time. Do not read them again without a change reported.
   */
  public cacheRealFiles(): void {
    if (!this._cachesRealFiles) {
      this._cachesRealFiles = true;
      this.invalidateRealFiles();
      this._languageService?.dispose();
      this._languageService = undefined;
    }
  }

  /**
   * Forgets what was read of the real files and of the directories (see {@link cacheRealFiles}): a file was created,
   * changed or deleted.
   *
   * N.B. TypeScript resolves the imports of a file again only when its version changes: the files importing a module it
   * found nowhere, or without types, get another one, so that it finds the ones created or installed meanwhile. A module
   * it found needs none, TypeScript telling by itself when the file is deleted.
   */
  public invalidateRealFiles(): void {
    this._moduleResolutionCache = undefined;
    this._lastRealFileVersions.clear();
    this._forgetReads();
    for (const importer of this._unresolvedImporters) {
      this._importVersions.set(importer, this._version);
    }

    this._unresolvedImporters.clear();
  }

  /**
   * Makes the next Program resolve the imports of every file again, also of the ones that did not change: TypeScript
   * otherwise keeps the import of a module found nowhere until the file importing it changes, though the module was created
   * or installed meanwhile. For the editor, whose files are read again at each request; the build tools report the
   * changes with {@link invalidateRealFiles}.
   */
  public resolveModulesAgain(): void {
    this._resolvesModulesAgain = 'next';
    this._version++;
  }

  /**
   * Registers a real project file as a root file for the Program, so the
   * LanguageService's module resolver can find it when a virtual shim
   * imports the corresponding component class.
   *
   * @param fileName - The path of the file.
   */
  public registerRealFile(fileName: string): void {
    if (!this._realFiles.has(fileName)) {
      this._realFiles.add(fileName);
      this._version++;
    }
  }

  /**
   * Removes a real project file, e.g. when its source DSL file is deleted from
   * the project or no longer matches the plugin.
   *
   * @param fileName - The path of the file.
   */
  public removeRealFile(fileName: string): void {
    if (this._realFiles.delete(fileName)) {
      this._version++;
    }
  }

  /**
   * Updates (or creates) the virtual shim for the given path, bumping its
   * version only if the content actually changed, also from the one it had when it was removed:
   * this avoids invalidating the LanguageService's internal cache for no-op writes.
   *
   * @param virtualPath - The path of the shim.
   * @param content - The source of the shim.
   */
  public upsertVirtualFile(virtualPath: string, content: string): void {
    const removed = this._removedVirtualFiles.get(virtualPath);
    this._removedVirtualFiles.delete(virtualPath);
    if (removed?.content === content) {
      this._virtualFiles.set(virtualPath, removed);
      lastEntryVersion++;
      return;
    }

    upsertEntry(this._virtualFiles, virtualPath, content);
  }

  /**
   * Removes a virtual shim, e.g. when its source DSL file is deleted from
   * the project or no longer matches the plugin.
   *
   * @param virtualPath - The path of the shim.
   */
  public removeVirtualFile(virtualPath: string): void {
    const shim = this._virtualFiles.get(virtualPath);
    if (shim) {
      this._removedVirtualFiles.set(virtualPath, shim);
      removeEntry(this._virtualFiles, virtualPath);
    }
  }

  /**
   * Builds a LanguageServiceHost backed by:
   * - the virtual files, for generated shims
   * - the documents open in an editor, for their unsaved text
   * - the real filesystem (via ts.sys), for actual project source files
   *
   * The root file names are read lazily, so the host always reflects the latest
   * project files and registered real files without needing to be rebuilt. The
   * shims come in the order of their paths, not in the one they are written in:
   * TypeScript reuses nothing of a Program whose root files change order.
   *
   * @returns The host.
   */
  private _createHost(): LanguageServiceHost {
    // TypeScript declares these two on the host of a Program alone, and reads them from this one too
    const host: LanguageServiceHost & Pick<CompilerHost, 'getModuleResolutionCache' | 'hasInvalidatedResolutions'> = {
      getProjectVersion: () => {
        this._readAgain();
        return `${this._version}-${lastEntryVersion}`;
      },
      getScriptFileNames: () => {
        // Asked for to build a Program, which the shims removed until now are not part of
        this._removedVirtualFiles.clear();
        this._resolvesModulesAgain = this._resolvesModulesAgain === 'next' ? 'now' : undefined;
        return [
          ...new Set([...this._projectFileNames, ...this._realFiles]),
          ...[...this._virtualFiles.keys()].sort(),
        ];
      },
      getScriptVersion: fileName => {
        const virtual = this._virtualFiles.get(fileName);
        const version = virtual ? String(virtual.version) : getOverlayVersion(fileName) ?? this._getRealFileVersion(fileName);
        const importVersion = this._importVersions.get(normalizeFileName(fileName));
        return importVersion === undefined ? version : `${version}-${importVersion}`;
      },
      getScriptSnapshot: fileName => this._getScriptSnapshot(fileName),
      getCurrentDirectory: () => process.cwd(),
      getCompilationSettings: () => this._compilerOptions ?? {},
      getDefaultLibFileName: options => getDefaultLibFilePath(options),
      fileExists: fileName => this._virtualFiles.has(fileName) || documentOverlays.has(normalizeFileName(fileName)) || this._realFileExists(fileName),
      readFile: fileName => this._readFile(fileName),
      readDirectory: sys.readDirectory,
      directoryExists: directoryName => this._directoryExists(directoryName),
      getDirectories: sys.getDirectories,
      realpath: sys.realpath,
      hasInvalidatedResolutions: () => this._resolvesModulesAgain === 'now',
    };

    if (this._cachesRealFiles) {
      host.resolveModuleNameLiterals = (moduleLiterals, containingFile, redirectedReference, options, containingSourceFile) => this._resolveModuleNameLiterals(host, moduleLiterals, containingFile, redirectedReference, options, containingSourceFile);
      // Where TypeScript finds how the project imports a package linked elsewhere (pnpm): without it, a type inferred from one cannot be named (TS2883)
      host.getModuleResolutionCache = () => this._getModuleResolutionCache();
    }

    return host;
  }

  /**
   * Resolves the modules a file imports, with the cache of the resolutions every Program shares while the real files are
   * cached (see {@link cacheRealFiles}), as TypeScript resolves them with a cache of its own for each Program, and keeps
   * the file among the {@link _unresolvedImporters} if one is found nowhere or without types.
   *
   * @param host - The host of the LanguageService, which tells the files and the directories that exist.
   * @param moduleLiterals - The module specifiers.
   * @param containingFile - The path of the file importing the modules.
   * @param redirectedReference - The project reference the file is redirected to, if any.
   * @param options - The compiler options of the Program.
   * @param containingSourceFile - The file importing the modules, which tells the resolution mode of each import.
   * @returns The resolution of each module, in the order of the specifiers.
   */
  private _resolveModuleNameLiterals(host: ModuleResolutionHost, moduleLiterals: readonly StringLiteralLike[], containingFile: string, redirectedReference: ResolvedProjectReference | undefined, options: CompilerOptions, containingSourceFile: SourceFile): ResolvedModuleWithFailedLookupLocations[] {
    const cache = this._getModuleResolutionCache();
    const resolutions = moduleLiterals.map(literal => resolveModuleName(literal.text, containingFile, options, host, cache, redirectedReference, getModeForUsageLocation(containingSourceFile, literal, options)));
    if (resolutions.some(({ resolvedModule }) => !resolvedModule || JAVASCRIPT_EXTENSION.test(resolvedModule.extension))) {
      this._unresolvedImporters.add(normalizeFileName(containingFile));
    }

    return resolutions;
  }

  /**
   * Returns the cache of the module resolutions, created at the first resolution under the current compiler options.
   *
   * @returns The cache.
   */
  private _getModuleResolutionCache(): ModuleResolutionCache {
    // The paths are kept as written: on a file system ignoring the case, two spellings of a path only share less
    return this._moduleResolutionCache ??= createModuleResolutionCache(process.cwd(), fileName => fileName, this._compilerOptions ?? {});
  }

  /**
   * Returns the text of a file as TypeScript reads it. The one of a file on disk is read when it is asked for: every new
   * Program takes the snapshots of all its files, to parse only the ones whose version changed.
   *
   * @param fileName - The path of the file.
   * @returns The snapshot, empty for a file that cannot be read, `undefined` if it doesn't exist.
   */
  private _getScriptSnapshot(fileName: string): IScriptSnapshot | undefined {
    const content = (this._virtualFiles.get(fileName) ?? documentOverlays.get(normalizeFileName(fileName)))?.content;
    if (content !== undefined) {
      return ScriptSnapshot.fromString(content);
    }

    if (!this._realFileExists(fileName)) {
      return undefined;
    }

    let text: string | undefined;
    const readText = () => text ??= sys.readFile(fileName) ?? '';
    return {
      getText: (start, end) => readText().substring(start, end),
      getLength: () => readText().length,
      getChangeRange: () => undefined
    };
  }

  /**
   * Reads a file: a virtual shim, the unsaved text of an open document, or the file on disk.
   *
   * @param fileName - The path of the file.
   * @returns Its text, or `undefined` if it doesn't exist or cannot be read.
   */
  private _readFile(fileName: string): string | undefined {
    const virtual = this._virtualFiles.get(fileName);
    if (virtual) {
      return virtual.content;
    }

    const overlay = documentOverlays.get(normalizeFileName(fileName));
    return overlay ? overlay.content : this._realFileExists(fileName) ? sys.readFile(fileName) : undefined;
  }

  /**
   * Forgets what the last request read of the real files and of the directories, when another one is being answered: the
   * steps of a request read each of them once. While the real files are cached (see {@link cacheRealFiles}) only a change
   * reported forgets them.
   */
  private _readAgain(): void {
    const diskReads = this._cachesRealFiles ? undefined : getDiskReads();
    if (this._diskReads !== diskReads) {
      this._diskReads = diskReads;
      this._forgetReads();
    }
  }

  /**
   * Forgets the versions and the existence read of the real files and of the directories, which are read again when the
   * LanguageService asks for them.
   */
  private _forgetReads(): void {
    this._version++;
    this._realFileVersions.clear();
    this._realFileExistence.clear();
    this._directoryExistence.clear();
  }

  /**
   * Tells whether a real file exists on disk, as read once (see {@link _readAgain}).
   *
   * @param fileName - The path of the file.
   * @returns `true` if the file exists.
   */
  private _realFileExists(fileName: string): boolean {
    this._readAgain();
    return readOnce(this._realFileExistence, fileName, sys.fileExists);
  }

  /**
   * Tells whether a directory exists on disk, as read once (see {@link _readAgain}).
   *
   * @param directoryName - The path of the directory.
   * @returns `true` if the directory exists.
   */
  private _directoryExists(directoryName: string): boolean {
    this._readAgain();
    return readOnce(this._directoryExistence, directoryName, sys.directoryExists);
  }

  /**
   * Synthetic version string for a real file, based on its mtime, so the
   * LanguageService can detect when a source file has changed on disk.
   * Falls back to the last known version (or '0') if the file can no longer
   * be stat'd, to avoid spurious invalidation churn. It is read once (see {@link _readAgain}).
   *
   * @param fileName - The path of the file.
   * @returns The version of the file.
   */
  private _getRealFileVersion(fileName: string): string {
    const key = normalizeFileName(fileName);
    this._readAgain();
    const read = this._realFileVersions.get(key);
    if (read !== undefined) {
      return read;
    }

    const version = readFileVersion(fileName);
    if (version === undefined) {
      return this._lastRealFileVersions.get(key) ?? '0';
    }

    this._realFileVersions.set(key, version);
    this._lastRealFileVersions.set(key, version);
    return version;
  }
}

/**
 * The instance used by the functions exported at module level, i.e. by the build tools.
 */
const defaultProjectLanguageService = new ProjectLanguageService();

/**
 * Returns the instance of a TypeScript project, creating it on first use.
 *
 * @param configPath - The path of the `tsconfig.json` of the project, `undefined` for a file outside of any project.
 * @returns The instance of the project, the default one when no `tsconfig.json` is given.
 */
export function getProjectLanguageService(configPath: string | undefined): ProjectLanguageService {
  if (!configPath) {
    return defaultProjectLanguageService;
  }

  return getOrInsertComputed(projectLanguageServices, normalizeFileName(configPath), () => new ProjectLanguageService());
}

/**
 * Disposes the instances created for the TypeScript projects (see `getProjectLanguageService`), e.g. when the
 * language server shuts down. The default instance is left untouched.
 */
export function disposeProjectLanguageServices(): void {
  for (const instance of projectLanguageServices.values()) {
    instance.dispose();
  }

  projectLanguageServices.clear();
}

/**
 * Makes every project resolve the imports of its files again (see {@link ProjectLanguageService.resolveModulesAgain}): for the
 * language server, told that a module was created or a package installed.
 */
export function resolveModulesAgain(): void {
  defaultProjectLanguageService.resolveModulesAgain();
  for (const instance of projectLanguageServices.values()) {
    instance.resolveModulesAgain();
  }
}

/**
 * Sets the unsaved text of a document open in an editor, read by every LanguageService in place of the file
 * on disk, so that a template sees the changes made to the class of its component before they are saved.
 *
 * @param fileName - The path of the document.
 * @param text - The text of the document.
 */
export function setDocumentOverlay(fileName: string, text: string): void {
  upsertEntry(documentOverlays, normalizeFileName(fileName), text);
}

/**
 * Removes the unsaved text of a document, e.g. when it is closed: the file on disk is read again.
 *
 * @param fileName - The path of the document.
 */
export function removeDocumentOverlay(fileName: string): void {
  removeEntry(documentOverlays, normalizeFileName(fileName));
}

/**
 * Reads the unsaved text of a document open in an editor.
 *
 * @param fileName - The path of the document.
 * @returns Its text, or `undefined` if it is not open.
 */
export function readDocumentOverlay(fileName: string): string | undefined {
  return documentOverlays.get(normalizeFileName(fileName))?.content;
}

/**
 * Reads a file of the project: the unsaved text of the document, if it is open in an editor, or the file on disk.
 *
 * @param fileName - The path of the file.
 * @returns Its text, or `undefined` if it doesn't exist or cannot be read.
 */
export function readDocument(fileName: string): string | undefined {
  return readDocumentOverlay(fileName) ?? (sys.fileExists(fileName) ? sys.readFile(fileName) : undefined);
}

/**
 * Tells the version of the text {@link readDocument} gives, for a caller keeping what it read of a file to know, without
 * reading it, whether it changed.
 *
 * @param fileName - The path of the file.
 * @returns The version, `undefined` if the file doesn't exist.
 */
export function readDocumentVersion(fileName: string): string | undefined {
  return getOverlayVersion(fileName) ?? readFileVersion(fileName);
}

/**
 * Returns the shared LanguageService of the default instance (see {@link ProjectLanguageService.getLanguageService}).
 *
 * @param compilerOptions - The compilerOptions loaded from the project tsconfig.
 * @param fileNames - The project files loaded from the project tsconfig.
 * @returns The LanguageService.
 */
export function getLanguageService(compilerOptions: CompilerOptions, fileNames?: readonly string[]): LanguageService {
  return defaultProjectLanguageService.getLanguageService(compilerOptions, fileNames);
}

/**
 * Disposes the LanguageService of the default instance and clears all associated state
 * (virtual files, real file version cache, known root files). Call this
 * from `configureServer` -> `httpServer.on('close', ...)`, or from
 * `closeBundle`, to avoid leaking a stale instance across server restarts.
 */
export function disposeLanguageService(): void {
  defaultProjectLanguageService.dispose();
}

/**
 * Reads the versions and the existence of the real files once for the default instance, until a change is reported
 * with {@link invalidateRealFiles} (see {@link ProjectLanguageService.cacheRealFiles}).
 */
export function cacheRealFiles(): void {
  defaultProjectLanguageService.cacheRealFiles();
}

/**
 * Forgets what the default instance read of the real files, a file having been created, changed or deleted (see
 * {@link ProjectLanguageService.invalidateRealFiles}).
 */
export function invalidateRealFiles(): void {
  defaultProjectLanguageService.invalidateRealFiles();
}

/**
 * Registers a real project file as a root file for the Program of the default instance.
 *
 * @param fileName - The path of the file.
 */
export function registerRealFile(fileName: string): void {
  defaultProjectLanguageService.registerRealFile(fileName);
}

/**
 * Removes a real project file from the default instance.
 *
 * @param filename - The path of the file.
 */
export function removeRealFile(filename: string): void {
  defaultProjectLanguageService.removeRealFile(filename);
}

/**
 * Updates (or creates) a virtual shim of the default instance.
 *
 * @param virtualPath - The path of the shim.
 * @param content - The source of the shim.
 */
export function upsertVirtualFile(virtualPath: string, content: string): void {
  defaultProjectLanguageService.upsertVirtualFile(virtualPath, content);
}

/**
 * Removes a virtual shim of the default instance.
 *
 * @param virtualPath - The path of the shim.
 */
export function removeVirtualFile(virtualPath: string): void {
  defaultProjectLanguageService.removeVirtualFile(virtualPath);
}

/**
 * Returns the registry of the files parsed for the LanguageServices, creating it on first use: one for every project, so
 * that the ones compiled with the same options share the syntax trees of the files they have in common, first of all the
 * libraries of TypeScript.
 *
 * N.B. Deliberate: TypeScript puts in the key of the options the folder the `paths` are relative to, different in every
 * project declaring some, which would share nothing. It only tells how the modules are resolved, which no parsed file
 * holds, so it is left out.
 *
 * @returns The registry.
 */
function getDocumentRegistry(): DocumentRegistry {
  if (!documentRegistry) {
    const registry = createDocumentRegistry();
    documentRegistry = { ...registry, getKeyForCompilationSettings: settings => registry.getKeyForCompilationSettings({ ...settings, pathsBasePath: undefined }) };
  }

  return documentRegistry;
}

/**
 * Gives the version of the unsaved text of a document, never the one of a file on disk.
 *
 * @param fileName - The path of the document.
 * @returns The version, `undefined` if the document is not open.
 */
function getOverlayVersion(fileName: string): string | undefined {
  const overlay = documentOverlays.get(normalizeFileName(fileName));
  return overlay && `overlay-${overlay.version}`;
}

/**
 * Reads the version of a file on disk: when it was last modified.
 *
 * @param fileName - The path of the file.
 * @returns The version, `undefined` if the file cannot be read.
 */
function readFileVersion(fileName: string): string | undefined {
  try {
    return String(statSync(fileName).mtimeMs);
  } catch {
    return undefined;
  }
}

/**
 * Updates (or creates) a versioned entry, giving it a new version only if its content actually changed: the next of
 * {@link lastEntryVersion}, never the one of an entry removed before.
 *
 * @param entries - The entries.
 * @param key - The key of the entry.
 * @param content - The new content.
 */
function upsertEntry(entries: Map<string, VirtualFileEntry>, key: string, content: string): void {
  const existing = entries.get(key);
  if (existing?.content !== content) {
    entries.set(key, {
      content,
      version: ++lastEntryVersion,
    });
  }
}

/**
 * Removes a versioned entry, taking the next of {@link lastEntryVersion} for its removal.
 *
 * @param entries - The entries.
 * @param key - The key of the entry.
 */
function removeEntry(entries: Map<string, VirtualFileEntry>, key: string): void {
  if (entries.delete(key)) {
    lastEntryVersion++;
  }
}

/**
 * Reads a fact about a path from the disk the first time it is asked, then from the facts read.
 *
 * @param facts - The facts read, by the normalized path.
 * @param path - The path.
 * @param read - Reads the fact from the disk.
 * @returns The fact.
 */
function readOnce(facts: Map<string, boolean>, path: string, read: (path: string) => boolean): boolean {
  const key = normalizeFileName(path);
  let fact = facts.get(key);
  if (fact === undefined) {
    fact = read(path);
    facts.set(key, fact);
  }

  return fact;
}
