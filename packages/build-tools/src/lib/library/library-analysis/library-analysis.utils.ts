import { type ComponentOrDirectiveMetadata, extractComponentsMetadataFromSourceFile, extractDirectivesMetadataFromSourceFile } from '@xaendar/compiler';
import { loadTsConfig } from '@xaendar/language-core';
import { posix } from 'node:path';
import { canHaveDecorators, createProgram, createSourceFile, forEachChild, getCombinedModifierFlags, getDecorators, isClassDeclaration, isFunctionLike, isImportDeclaration, isPropertyDeclaration, isTypeOnlyExportDeclaration, ModifierFlags, type Node, type Program, ScriptTarget, type SourceFile, type Symbol, SymbolFlags, SyntaxKind, type TypeChecker } from 'typescript';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryBuild } from '../../types/library-build.type';
import type { LibrarySecondaryEntry } from '../../types/library-secondary-entry.type';
import type { WorkspaceLibrary } from '../../types/workspace-library.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { withLibraryDependencies } from '../../utils/workspace-libraries/workspace-libraries.utils';

/**
 * What a file declaring a component or a directive contains: the decorator, whose presence tells it from the files that
 * can be skipped without parsing them.
 */
const DECLARATION_DECORATOR = /@(?:WebComponent|Directive)\s*\(/;

/**
 * The folder of the package holding the build for the server of a library rendering on the server.
 */
const SERVER_FOLDER = 'server';

/**
 * The paths of the `exports` of the package of a library the build gives to files of its own, which neither a secondary
 * entry nor the module of a component or of a directive can take. `./angular` is one too with the wrappers for Angular.
 */
const RESERVED_PATHS: ReadonlySet<string> = new Set(['./elements', './jsx', './vue', './package.json', './custom-elements.json', './xaendar-manifest.json']);

/**
 * What runs code when it is evaluated: a call, as `new`, a tagged template and a decorator are, and an expression
 * written for what it does (`window.theme = 'dark'`).
 */
const RUNNING_CODE: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.CallExpression,
  SyntaxKind.NewExpression,
  SyntaxKind.TaggedTemplateExpression,
  SyntaxKind.Decorator,
  SyntaxKind.ExpressionStatement
]);

/**
 * The files of the program that are modules of the build, a JSON file or a JavaScript one, whose name keeps its
 * extension, being none.
 */
const SOURCE_FILE = /\.[cm]?tsx?$/;

/**
 * The stories of the components, for Storybook: no part of the package, as its specs.
 */
const STORIES_RE = /\.stories\.tsx?$/;

/**
 * Creates the TypeScript program of a library: the files of the `tsconfig.json` of its folder, its stories left out, with its options,
 * emitting only the declarations of its sources into the folder of its build, where they keep their paths relative to
 * the folder of the entry, as the modules of the build do: the options sending them elsewhere (`declarationDir`, `outFile`)
 * or writing a file of the incremental build (`composite`, `incremental`) are left out. The libraries of the workspace it
 * depends on lead to their builds (see `withLibraryDependencies`).
 *
 * @param library - The library.
 * @param outDir - The folder of the build.
 * @returns The program.
 * @throws A {@link XaendarPluginError} when the `tsconfig.json` of the library cannot be read.
 */
export function createLibraryProgram(library: LibraryBuild, outDir: string): Program {
  const { options, fileNames, error } = loadTsConfig(library.root);
  if (error) {
    throw new XaendarPluginError(error);
  }

  return createProgram(fileNames.filter(fileName => !STORIES_RE.test(fileName)), Object.assign({}, withLibraryDependencies(options, library.dependencies), {
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    declarationMap: false,
    sourceMap: false,
    // Options of the source maps no longer emitted, which TypeScript rejects without them
    inlineSourceMap: false,
    inlineSources: false,
    mapRoot: undefined,
    sourceRoot: undefined,
    rootDir: posix.dirname(library.entry),
    outDir,
    declarationDir: undefined,
    outFile: undefined,
    composite: false,
    incremental: false,
    tsBuildInfoFile: undefined
  }));
}

/**
 * Reads what the build of a library needs of its sources: the modules of its program (the files of its `tsconfig.json`
 * and the ones they import) declaring its components and directives, each one
 * an entry of the build named after its path relative to the folder of the entry (`card/card.xd.component`), every
 * selector they define, its secondary entries, named the same way (`testing/index`), the other modules the entry and the
 * secondary entries export from (see {@link collectReExports}), and what the entry and the
 * secondary entries export, with the modules of the exported components and directives, which the package exports by
 * paths of their own.
 *
 * @param library - The library.
 * @param program - The program of the library (see {@link createLibraryProgram}).
 * @returns The analysis.
 * @throws If the entry is not a file of the program (a path without its extension, a file its `tsconfig.json` leaves
 *   out), whose exports would be read as none, if a module declares a component or a directive outside of the folder of
 *   the entry, or, when the library
 *   renders on the server, in its folder `server`, where the build for the server goes, or in a file whose path the
 *   package gives to one the build writes (`src/elements.ts`), or two of them define the same
 *   selector, or if a secondary entry cannot be built (see {@link collectSecondaryEntries}), or
 *   another module exported (see {@link collectReExports}).
 */
export async function analyzeLibrary(library: WorkspaceLibrary, program: Program): Promise<LibraryAnalysis> {
  if (!program.getSourceFile(library.entry)) {
    throw new XaendarPluginError(`The entry ${library.entry} of ${library.name} is not a file of the program of its tsconfig.json: write its path with its extension, such as src/public-api.ts, and include it.`);
  }

  const base = posix.dirname(library.entry);
  const entry = toEntryName(base, library.entry);
  const entries: Record<string, string> = { [entry]: library.entry };
  const modules = new Map<string, string>();
  const metadatas = new Map<string, ComponentOrDirectiveMetadata>();
  const selectors = new Array<string>();
  // Every source of the program, the ones its root files import included: a tsconfig.json may list its entry alone
  const sourceFiles = program.getSourceFiles();
  for (let i = 0; i < sourceFiles.length; i++) {
    if (sourceFiles[i].isDeclarationFile || program.isSourceFileFromExternalLibrary(sourceFiles[i])) {
      continue;
    }

    const fileName = toPosixPath(sourceFiles[i].fileName);
    const declared = await extractDeclarations(program, fileName);
    if (!declared?.size) {
      continue;
    }

    if (!fileName.startsWith(`${base}/`)) {
      throw new XaendarPluginError(`${fileName} declares a component or a directive outside of ${base}, the folder of the entry of ${library.name}.`);
    }

    const name = toEntryName(base, fileName);
    // The build for the server empties the folder `server` of the package, which would lose the module of the browser
    if (library.ssr && name.startsWith(`${SERVER_FOLDER}/`)) {
      throw new XaendarPluginError(`${fileName} declares a component or a directive in ${base}/${SERVER_FOLDER}, the folder of the package holding the build for the server of ${library.name}, which renders on the server: move it to another folder.`);
    }

    if (isReservedPath(`./${name}`, library)) {
      throw new XaendarPluginError(`${fileName} declares a component or a directive and takes the path ./${name} of the exports the package of ${library.name} gives to a file the build writes: rename it.`);
    }

    entries[name] = fileName;
    modules.set(fileName, name);
    for (const metadata of declared.values()) {
      const selector = metadata.type === 'directive' ? `@@${metadata.selector}` : metadata.selector;
      if (selectors.includes(selector)) {
        throw new XaendarPluginError(`The selector "${metadata.selector}" of ${metadata.className} is declared twice in ${library.name}.`);
      }

      selectors.push(selector);
      metadatas.set(`${name}#${metadata.className}`, metadata);
    }
  }

  const secondaryEntries = collectSecondaryEntries(library, program, base, entries, modules);
  const reExports = collectReExports(library, program, base, [entry, ...Object.values(secondaryEntries).map(({ name }) => name)], entries);
  const exports = collectExports(program, entry, secondaryEntries, entries, modules, metadatas);
  const declarations = new Map<string, ComponentOrDirectiveMetadata>();
  const paths = Object.values(exports);
  for (let i = 0; i < paths.length; i++) {
    const keys = Object.values(paths[i]);
    for (let j = 0; j < keys.length; j++) {
      declarations.set(keys[j], metadatas.get(keys[j])!);
    }
  }

  return { base, entry, entries, secondaryEntries, reExports, modules, exports, declarations, selectors, entrySideEffects: hasOwnSideEffects(program.getSourceFile(library.entry)!) };
}

/**
 * Reads the secondary entries of a library (see `XaendarLibraryOptions['entries']`), adding each module to the entries
 * of the build, named after its path relative to the folder of the entry, as the modules of the components are.
 *
 * @param library - The library.
 * @param program - The program of the library.
 * @param base - The folder of the entry.
 * @param entries - The entries of the build, by name, filled.
 * @param modules - The modules declaring a component or a directive, mapped to their name.
 * @returns The secondary entries, by the path of the `exports` of the package they take.
 * @throws If a secondary entry takes the path of the module of a component or of a directive, or one the package gives
 *   to a file of its own (`./elements`, `./jsx`, `./vue`, `./angular`, `./package.json`, the
 *   manifests), if its module is missing or is
 *   not a file of the program, or is outside of the folder of the entry, or, when the library renders on the server, in
 *   its folder `server`, which the build for the server empties.
 */
function collectSecondaryEntries(library: WorkspaceLibrary, program: Program, base: string, entries: Record<string, string>, modules: ReadonlyMap<string, string>): Record<string, LibrarySecondaryEntry> {
  const secondaryEntries: Record<string, LibrarySecondaryEntry> = {};
  if (!library.entries) {
    return secondaryEntries;
  }

  const modulePaths = new Set(Array.from(modules.values(), name => `./${name}`));
  const paths = Object.keys(library.entries);
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    const fileName = library.entries[path];
    const isReserved = isReservedPath(path, library);
    if (isReserved || modulePaths.has(path)) {
      throw new XaendarPluginError(`The secondary entry ${path} of ${library.name} takes the path of the exports its package gives to ${isReserved ? 'a file the build writes' : 'the module of a component or of a directive'}: choose another path.`);
    }

    const sourceFile = program.getSourceFile(fileName);
    if (!sourceFile) {
      throw new XaendarPluginError(`The module ${fileName} of the secondary entry ${path} of ${library.name} is missing or is not a file of the program of its tsconfig.json: write its path with its extension, relative to the folder of the library, such as src/testing/index.ts, and include it.`);
    }

    if (!fileName.startsWith(`${base}/`)) {
      throw new XaendarPluginError(`The module ${fileName} of the secondary entry ${path} of ${library.name} is outside of ${base}, the folder of the entry, which the package keeps the paths of the modules relative to: move it there.`);
    }

    const name = toEntryName(base, fileName);
    if (library.ssr && name.startsWith(`${SERVER_FOLDER}/`)) {
      throw new XaendarPluginError(`The module ${fileName} of the secondary entry ${path} of ${library.name} is in ${base}/${SERVER_FOLDER}, the folder of the package holding the build for the server of the library, which renders on the server: move it to another folder.`);
    }

    entries[name] = fileName;
    secondaryEntries[path] = { name, sideEffects: hasOwnSideEffects(sourceFile) };
  }

  return secondaryEntries;
}

/**
 * Tells whether the package of a library gives a path of its `exports` to a file the build writes.
 *
 * @param path - The path, starting with `./`.
 * @param library - The library.
 * @returns `true` when it does.
 */
function isReservedPath(path: string, library: WorkspaceLibrary): boolean {
  return RESERVED_PATHS.has(path) || (path === './angular' && !!library.wrappers?.includes('angular'));
}

/**
 * Adds to the entries of the build the modules of the library that its entry and its secondary entries export from,
 * through other re-exports too, beside the ones of the components and of the directives: written into the module of the
 * entry, which imports every component, a function would bring them all into the application importing it. A type leaves
 * no code, and a module outside of the folder of the entry has no path in the package: neither is one.
 *
 * @param library - The library.
 * @param program - The program of the library.
 * @param base - The folder of the entry.
 * @param exporting - The names of the entry and of the secondary entries in the build.
 * @param entries - The entries of the build, by name, filled.
 * @returns The names of the modules added.
 * @throws If the library renders on the server and one of them is in its folder `server`, which the build for the server
 *   empties.
 */
function collectReExports(library: WorkspaceLibrary, program: Program, base: string, exporting: readonly string[], entries: Record<string, string>): string[] {
  const reExports = new Array<string>();
  const checker = program.getTypeChecker();
  for (let i = 0; i < exporting.length; i++) {
    const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(entries[exporting[i]])!);
    const symbols = moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : [];
    for (let j = 0; j < symbols.length; j++) {
      const sourceFile = symbols[j].declarations?.some(isTypeOnlyExportDeclaration) ? undefined : resolveAlias(checker, symbols[j]).valueDeclaration?.getSourceFile();
      const fileName = sourceFile && toPosixPath(sourceFile.fileName);
      if (!fileName?.startsWith(`${base}/`) || sourceFile!.isDeclarationFile || !SOURCE_FILE.test(fileName)) {
        continue;
      }

      const name = toEntryName(base, fileName);
      if (Object.hasOwn(entries, name)) {
        continue;
      }

      if (library.ssr && name.startsWith(`${SERVER_FOLDER}/`)) {
        throw new XaendarPluginError(`${fileName}, which ${library.name} exports ${symbols[j].name} from, is in ${base}/${SERVER_FOLDER}, the folder of the package holding the build for the server of the library, which renders on the server: move it to another folder.`);
      }

      entries[name] = fileName;
      reExports.push(name);
    }
  }

  return reExports;
}

/**
 * Tells whether an entry runs code of its own when it is evaluated, which the bundlers have to keep: an import for its
 * side effects (`import './setup'`), whose module the build may put into the one importing it, or a statement running
 * some (see {@link runsCode}).
 *
 * N.B. Deliberate: a `const VERSION = '1'` or a class is none. Listed among the side effects of the package, the entry
 * brings every component into the application importing one.
 *
 * @param sourceFile - The module.
 * @returns `true` when it does.
 */
function hasOwnSideEffects(sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(statement => isImportDeclaration(statement) ? !statement.importClause : runsCode(statement));
}

/**
 * Tells whether evaluating a node runs code (see {@link RUNNING_CODE}), leaving out what runs later: the body of a
 * function, and the value of a field, given to each instance.
 *
 * @param node - The node.
 * @returns `true` when it does.
 */
function runsCode(node: Node): boolean {
  if (RUNNING_CODE.has(node.kind)) {
    return true;
  }

  if (isFunctionLike(node) || (isPropertyDeclaration(node) && !(getCombinedModifierFlags(node) & ModifierFlags.Static))) {
    return canHaveDecorators(node) && !!getDecorators(node)?.length;
  }

  return !!forEachChild(node, runsCode);
}

/**
 * Gives the symbol an exported one leads to: the declaration behind a re-export, or itself.
 *
 * @param checker - The type checker of the program.
 * @param symbol - The symbol.
 * @returns The symbol declared.
 */
function resolveAlias(checker: TypeChecker, symbol: Symbol): Symbol {
  return symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

/**
 * Names a module in the build of a library: its path relative to the folder of the entry, without extension.
 *
 * @param base - The folder of the entry.
 * @param fileName - The path of the module.
 * @returns The name.
 */
function toEntryName(base: string, fileName: string): string {
  return fileName.slice(base.length + 1).replace(/\.[cm]?tsx?$/, '');
}

/**
 * Extracts the metadata of the components and of the directives a file of a library declares.
 *
 * @param program - The program of the library.
 * @param fileName - The path of the file.
 * @returns The metadata, keyed by class name, `undefined` when the file has no decorator of either.
 */
export async function extractDeclarations(program: Program, fileName: string): Promise<Map<string, ComponentOrDirectiveMetadata> | undefined> {
  const text = program.getSourceFile(fileName)?.text;
  if (!text || !DECLARATION_DECORATOR.test(text)) {
    return undefined;
  }

  const sourceFile = createSourceFile(fileName, text, ScriptTarget.Latest, true);
  const options = program.getCompilerOptions();
  const declarations = new Map<string, ComponentOrDirectiveMetadata>(await extractComponentsMetadataFromSourceFile(sourceFile, options));
  const directives = await extractDirectivesMetadataFromSourceFile(sourceFile, options);
  if (directives?.size) {
    for (const [className, directive] of directives) {
      declarations.set(className, directive);
    }
  }

  return declarations;
}

/**
 * Collects what the paths of the `exports` of the package of a library export: the components and directives its entry
 * exports, by `.`, the ones each secondary entry exports, by its path (`./testing`), and, by the path of each module
 * declaring one of them (`./card/card.xd.component`), the ones that module exports.
 *
 * @param program - The program of the library.
 * @param entry - The name of the entry.
 * @param secondaryEntries - The secondary entries, by path.
 * @param entries - The entries of the build, by name.
 * @param modules - The modules declaring a component or a directive, mapped to their name.
 * @param metadatas - Every component and directive, by the key of its declaration.
 * @returns The exports, by path.
 */
function collectExports(program: Program, entry: string, secondaryEntries: Readonly<Record<string, LibrarySecondaryEntry>>, entries: Readonly<Record<string, string>>, modules: ReadonlyMap<string, string>, metadatas: ReadonlyMap<string, ComponentOrDirectiveMetadata>): Record<string, Record<string, string>> {
  const checker = program.getTypeChecker();
  const exports: Record<string, Record<string, string>> = { '.': readExportedDeclarations(program, checker, entries[entry], modules, metadatas) };
  const secondaryPaths = Object.keys(secondaryEntries);
  for (let i = 0; i < secondaryPaths.length; i++) {
    exports[secondaryPaths[i]] = readExportedDeclarations(program, checker, entries[secondaryEntries[secondaryPaths[i]].name], modules, metadatas);
  }

  const entryPaths = Object.keys(exports);
  for (let i = 0; i < entryPaths.length; i++) {
    const keys = Object.values(exports[entryPaths[i]]);
    for (let j = 0; j < keys.length; j++) {
      const name = keys[j].slice(0, keys[j].indexOf('#'));
      exports[`./${name}`] ??= readExportedDeclarations(program, checker, entries[name], modules, metadatas);
    }
  }

  return exports;
}

/**
 * Reads the components and directives a module of a library exports, through re-exports too.
 *
 * @param program - The program of the library.
 * @param checker - The type checker of the program.
 * @param fileName - The path of the module.
 * @param modules - The modules declaring a component or a directive, mapped to their name.
 * @param metadatas - Every component and directive, by the key of its declaration.
 * @returns The key of the declaration of each one, by the name the module exports it as.
 */
function readExportedDeclarations(program: Program, checker: TypeChecker, fileName: string, modules: ReadonlyMap<string, string>, metadatas: ReadonlyMap<string, ComponentOrDirectiveMetadata>): Record<string, string> {
  const exported: Record<string, string> = {};
  const sourceFile = program.getSourceFile(fileName);
  const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
  if (!moduleSymbol) {
    return exported;
  }

  const symbols = checker.getExportsOfModule(moduleSymbol);
  for (let i = 0; i < symbols.length; i++) {
    const symbol = symbols[i];
    const declaration = resolveAlias(checker, symbol).declarations?.find(isClassDeclaration);
    const module = declaration && modules.get(toPosixPath(declaration.getSourceFile().fileName));
    const key = module && declaration.name && `${module}#${declaration.name.text}`;
    if (key && metadatas.has(key)) {
      exported[symbol.name] = key;
    }
  }

  return exported;
}
