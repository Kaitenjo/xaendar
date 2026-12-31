import { type ComponentMetadata, type ComponentOrDirectiveMetadata, type ContextCache, type DirectiveMetadata, type ExtensionRegistry, extractComponentsMetadataFromSourceFile, extractDirectivesMetadataFromSourceFile, findInheritanceFiles, type ImportedSymbol, isReactiveExport, readLibraryMetadata, readScopeExport, resolveExportedClass } from '@xaendar/compiler';
import { type CompilerOptions, createSourceFile, ScriptTarget } from 'typescript';
import { readDocument, readDocumentVersion } from '../language-service/language-service';
import type { DeclarationSummary } from '../types/declaration-summary.type';
import type { DeclarationsEntry } from '../types/declarations-entry.type';
import type { MetadataEntry } from '../types/metadata-entry.type';
import { NOT_IMPORTABLE } from '../utils/module-entries/module-entries.utils';
import { resolveModule, resolveModulePath } from '../utils/module-path/module-path.utils';
import { normalizeFileName, resolvePosixPath } from '../utils/path/path.utils';

/**
 * What a file declaring a component or a directive contains: the decorator, whose presence tells it from the files that
 * can be skipped without parsing them.
 */
const DECLARATION_DECORATOR = /@(?:WebComponent|Directive)\s*\(/;

/**
 * Cache of the metadata of the components and directives imported by the templates open in an editor:
 * the implementation of the `ContextCache` the compiler resolves the `@import`s of a template through.
 *
 * The metadata of a file are extracted again whenever its text changes, the unsaved one of an open document
 * included (see `readDocument`), or a file declaring one of the base classes of its components and directives does, and when
 * one of them is invalidated explicitly.
 */
export class TemplateMetadataCache implements ContextCache {
  /**
   * The metadata extracted from each file, keyed by its normalized path.
   */
  private readonly _entries = new Map<string, MetadataEntry>();
  /**
   * What was read of the components and directives of each file of the project declaring some, imported or not (see
   * `getDeclarations`), keyed by its normalized path.
   */
  private readonly _declarations = new Map<string, DeclarationsEntry>();
  /**
   * The metadata stored by selector (see `set`).
   */
  private readonly _selectors = new Map<string, ComponentOrDirectiveMetadata>();
  /**
   * The normalized paths of the files known to declare no component or directive, so that they are not read again.
   */
  private readonly _withoutDeclarations = new Set<string>();

  /**
   * Creates a cache.
   *
   * @param _compilerOptions - The options of the project, driving how the modules declaring the base classes are resolved.
   */
  constructor(private readonly _compilerOptions?: CompilerOptions) { }

  /**
   * Returns the metadata of a component or directive imported by a template, extracting them from the file declaring it,
   * or reading them from the manifest of its package, for one of a compiled library.
   *
   * @param name - The class name of the component or directive, or a selector stored through `set`.
   * @param path - The directory of the template and the path of the `@import`, or the path of the file declaring the class.
   * @returns The metadata of the class.
   * @throws If the module cannot be resolved or doesn't declare a component or directive with that name.
   */
  public async getOrInsert(name: string, path?: string | string[]): Promise<ComponentOrDirectiveMetadata> {
    const stored = this._selectors.get(name);
    if (!path && stored) {
      return stored;
    }

    const fileName = Array.isArray(path) ? resolveModulePath(path[0], path[1], this._compilerOptions) : path && resolvePosixPath(path);
    const metadata = fileName && (readLibraryMetadata(fileName, name) ?? (await this._getFileMetadatas(fileName))?.get(name) ?? await this._getReExportedMetadata(fileName, name));
    if (!metadata) {
      throw new Error(`Class "${name}" was not found in the import from ${Array.isArray(path) ? path[1] : path}`);
    }

    return metadata;
  }

  /**
   * Resolves what an `@import` specifier of a template imports: the metadata of the component or of the directive it
   * names, read from the file declaring it when the module re-exports it (a barrel), or any other export of the module,
   * reactive when reading it can read a signal (a namespace always is), as
   * the build tells it: the type-check reads it to narrow the signals the conditions of an `@if` call.
   * A symbol of a package keeps the path written in the `@import`, which the type-check code imports it with, and a
   * component or a directive of a compiled library is read from the manifest of its package.
   *
   * @param imported - The name of the export (`'default'` for the default one, `'*'` for a namespace import).
   * @param local - The name the template imports it as, which names a component or a directive exported as default.
   * @param baseDir - The directory of the template.
   * @param path - The path of the module, as written in the `@import`.
   * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
   * @returns The metadata of the component or of the directive, or the imported symbol.
   * @throws If the module cannot be resolved or read, or the manifest of its library cannot be read.
   */
  public async getImport(imported: string, local: string, baseDir: string, path: string, registry?: ExtensionRegistry): Promise<ComponentOrDirectiveMetadata | ImportedSymbol> {
    const resolved = resolveModule(baseDir, path, this._compilerOptions);
    const library = resolved && imported !== '*' ? readLibraryMetadata(resolved.fileName, imported) : undefined;
    if (library) {
      return library;
    }

    const metadatas = resolved && await this._getFileMetadatas(resolved.fileName);
    if (!resolved || !metadatas) {
      throw new Error(`Cannot find module "${path}"`);
    }

    const metadata = imported !== '*' && (metadatas.get(imported === 'default' ? local : imported) ?? await this._getReExportedMetadata(resolved.fileName, imported));
    if (metadata) {
      return metadata;
    }

    const symbol: ImportedSymbol = { type: 'symbol', modulePath: resolved.fileName, reactive: imported === '*' || isReactiveExport(resolved.fileName, imported, this._compilerOptions, registry) };
    if (resolved.external) {
      symbol.importPath = path;
    }

    // A scope gives the templates its components and its directives (`<legacy:acme-button>`)
    const scope = imported === '*' ? undefined : readScopeExport(resolved.fileName, imported, this._compilerOptions);
    if (scope) {
      symbol.scope = scope;
    }

    return symbol;
  }

  /**
   * Returns the metadata of every component and directive declared in a module, extracting them from its file.
   *
   * @param baseDir - The directory the path of the module is relative to.
   * @param modulePath - The path of the module, as written in the `@import`.
   * @returns The metadata, keyed by class name; `undefined` if the module cannot be resolved or read, or its metadata
   *   cannot be extracted (e.g. properties that clash).
   */
  public async getModuleMetadatas(baseDir: string, modulePath: string): Promise<ReadonlyMap<string, ComponentMetadata | DirectiveMetadata> | undefined> {
    const fileName = resolveModulePath(baseDir, modulePath, this._compilerOptions);
    if (fileName) {
      try {
        return await this._getFileMetadatas(fileName);
      } catch {
        // The completions propose its exports as they are: importing the class gives the error, in the analysis
        return undefined;
      }
    }
  }

  /**
   * Returns the components and directives declared in some files, reading the ones that were not read yet or changed
   * since: the files that are not modules to import (declarations, specs and tests), those that
   * cannot be read and those whose metadata cannot be extracted (e.g. properties that clash) are skipped.
   *
   * N.B. Deliberate, for memory: only a summary of each one is kept, the metadata holding the syntax tree of their file.
   * This reads every file of a project, of which the templates open import a few.
   *
   * @param fileNames - The paths of the files.
   * @returns The components and directives of each file declaring some, keyed by class name, `undefined` if none does.
   */
  public async getDeclarations(fileNames: readonly string[]): Promise<Map<string, ReadonlyMap<string, DeclarationSummary>> | undefined> {
    let declarations: Map<string, ReadonlyMap<string, DeclarationSummary>> | undefined;
    for (let i = 0; i < fileNames.length; i++) {
      const fileName = fileNames[i];
      const key = normalizeFileName(fileName);
      if (NOT_IMPORTABLE.test(fileName) || this._withoutDeclarations.has(key)) {
        continue;
      }

      try {
        const summaries = await this._getSummaries(fileName, key);
        if (summaries?.size) {
          declarations ??= new Map();
          declarations.set(fileName, summaries);
        }
      } catch {
        // The metadata of a file whose properties clash cannot be extracted: it has nothing to propose
      }
    }

    return declarations;
  }

  /**
   * Stores the metadata of a component or directive by its selector.
   *
   * @param selector - The selector.
   * @param value - The metadata.
   */
  public set(selector: string, value: ComponentOrDirectiveMetadata): void {
    this._selectors.set(selector, value);
  }

  /**
   * Discards the metadata extracted from a file, e.g. when it changes on disk, and the ones of the files whose
   * components and directives inherit from a class it declares.
   *
   * @param fileName - The path of the file.
   */
  public invalidate(fileName: string): void {
    const key = normalizeFileName(fileName);
    this._withoutDeclarations.delete(key);
    dropEntries(this._entries, key);
    dropEntries(this._declarations, key);
  }

  /**
   * Returns the other files the metadata of a file were read from: the ones declaring the base classes of its
   * components and directives.
   *
   * @param fileName - The path of the file.
   * @returns Their normalized paths, none when the metadata of the file were not extracted.
   */
  public getDependencies(fileName: string): readonly string[] {
    return [...this._entries.get(normalizeFileName(fileName))?.dependencies.keys() ?? []];
  }

  /**
   * Discards every metadata.
   */
  public clear(): void {
    this._entries.clear();
    this._declarations.clear();
    this._selectors.clear();
    this._withoutDeclarations.clear();
  }

  /**
   * Returns the metadata of the component or of the directive a module exports through a re-export (`export * from
   * './card'`, `export { Card as Tile } from './card'`), extracted from the file declaring it. The modules the re-exports
   * lead to are read from the disk.
   *
   * @param fileName - The path of the module.
   * @param exportedName - The name the module exports the class as, `'default'` for the default export.
   * @returns The metadata, `undefined` if the module exports no component nor directive under that name.
   */
  private async _getReExportedMetadata(fileName: string, exportedName: string): Promise<ComponentOrDirectiveMetadata | undefined> {
    const exported = resolveExportedClass(fileName, exportedName, this._compilerOptions);
    const className = exported?.declaration.name?.text;
    if (!exported || !className) {
      return undefined;
    }

    return (await this._getFileMetadatas(exported.sourceFile.fileName))?.get(className);
  }

  /**
   * Returns what the completions propose of the components and directives declared in a file, reading it again only when
   * its version changed. The metadata of a file no template imports are dropped once read.
   *
   * @param fileName - The path of the file.
   * @param key - Its normalized path.
   * @returns The components and directives, keyed by class name, `undefined` if the file declares none or cannot be read.
   */
  private async _getSummaries(fileName: string, key: string): Promise<ReadonlyMap<string, DeclarationSummary> | undefined> {
    const version = readDocumentVersion(fileName);
    const known = this._declarations.get(key);
    if (known && known.version === version) {
      return known.summaries;
    }

    const text = readDocument(fileName);
    if (text === undefined || !DECLARATION_DECORATOR.test(text)) {
      this._withoutDeclarations.add(key);
      return undefined;
    }

    const imported = this._entries.get(key);
    const { metadatas, dependencies } = imported?.text === text ? imported : await this._extractMetadatas(fileName, text);
    const summaries = new Map<string, DeclarationSummary>();
    for (const [className, metadata] of metadatas) {
      const { type, selector, modulePath } = metadata;
      summaries.set(className, type === 'component' ? { type, className, selector, modulePath, extends: metadata.extends, templateUrl: metadata.templateUrl } : { type, className, selector, modulePath });
    }

    this._declarations.set(key, { version, summaries, dependencies });
    return summaries;
  }

  /**
   * Returns the metadata of the components and directives declared in a file, extracting them again when its text changed,
   * or a file declaring their base classes did: a client that watches no file reports no change of it.
   *
   * @param fileName - The path of the file.
   * @returns The metadata, keyed by class name, or `undefined` if the file cannot be read.
   */
  private async _getFileMetadatas(fileName: string): Promise<ReadonlyMap<string, ComponentMetadata | DirectiveMetadata> | undefined> {
    const text = readDocument(fileName);
    if (text === undefined) {
      return undefined;
    }

    const key = normalizeFileName(fileName);
    const cached = this._entries.get(key);
    if (cached?.text === text && areUnchanged(cached.dependencies)) {
      return cached.metadatas;
    }

    const entry = await this._extractMetadatas(fileName, text);
    this._entries.set(key, entry);
    return entry.metadatas;
  }

  /**
   * Extracts the metadata of the components and directives declared in a file.
   *
   * @param fileName - The path of the file.
   * @param text - The text of the file.
   * @returns The metadata, with the text and the files they were read from.
   */
  private async _extractMetadatas(fileName: string, text: string): Promise<MetadataEntry> {
    const sourceFile = createSourceFile(fileName, text, ScriptTarget.Latest, true);
    const components = await extractComponentsMetadataFromSourceFile(sourceFile, this._compilerOptions);
    const metadatas = new Map<string, ComponentMetadata | DirectiveMetadata>(components);
    const directives = await extractDirectivesMetadataFromSourceFile(sourceFile, this._compilerOptions);
    if (directives?.size) {
      for (const [className, directive] of directives) {
        metadatas.set(className, directive);
      }
    }

    const dependencies = new Map<string, string | undefined>();
    for (const { typescriptNodes: { klass } } of metadatas.values()) {
      const files = findInheritanceFiles({ sourceFile, declaration: klass }, this._compilerOptions);
      for (let i = 0; i < files.length; i++) {
        dependencies.set(normalizeFileName(files[i]), readDocumentVersion(files[i]));
      }
    }

    return { text, metadatas, dependencies };
  }
}

/**
 * Tells whether the files some metadata were read from are still the ones they were.
 *
 * @param dependencies - The version each file had, keyed by its path.
 * @returns `true` if none of them changed.
 */
function areUnchanged(dependencies: MetadataEntry['dependencies']): boolean {
  for (const [fileName, version] of dependencies) {
    if (readDocumentVersion(fileName) !== version) {
      return false;
    }
  }

  return true;
}

/**
 * Drops the entry of a file that changed, and the ones of the files whose components and directives inherit from a class
 * it declares.
 *
 * @param entries - The entries, keyed by the normalized path of their file.
 * @param key - The normalized path of the file.
 */
function dropEntries(entries: Map<string, Pick<MetadataEntry, 'dependencies'>>, key: string): void {
  entries.delete(key);
  for (const [entryKey, { dependencies }] of entries) {
    if (dependencies.has(key)) {
      entries.delete(entryKey);
    }
  }
}
