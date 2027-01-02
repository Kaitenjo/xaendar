import { type ASTNode, ASTNodeType, type ClassDeclarationWithName, type ComponentMetadata, type ComponentOrDirectiveMetadata, createExtensionProject, type DirectiveMetadata, type ExtensionProject, type ExtensionRegistry, extractComponentMembers, getWebComponentDeclarations, type ImportNode, parseImportStatements, parseTemplate, rendersOnServer, resolveScopeMetadatas, type SymbolImport, TemplateError, typeCheckTemplateTolerant } from '@xaendar/compiler';
import { dirname, resolve } from 'node:path';
import * as typescript from 'typescript';
import { type CompilerOptions, createSourceFile, isClassDeclaration, type Program, ScriptTarget } from 'typescript';
import { getProjectLanguageService, type ProjectLanguageService, readDocument } from '../language-service/language-service';
import { TemplateMetadataCache } from '../template-metadata-cache/template-metadata-cache';
import type { DeclarationSummary } from '../types/declaration-summary.type';
import type { ExportCandidate } from '../types/export-candidate.type';
import type { ImportCandidate } from '../types/import-candidate.type';
import type { TemplateAnalysisResult } from '../types/template-analysis-result.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { ShimClass } from '../types/shim-class.type';
import type { TemplateImport } from '../types/template-import.type';
import type { TemplateShim } from '../types/template-shim.type';
import { readProjectConfig } from '../utils/compiler-options/compiler-options.utils';
import { startDiskReads } from '../utils/disk-reads/disk-reads.utils';
import { NOT_IMPORTABLE } from '../utils/module-entries/module-entries.utils';
import { resolveModulePath } from '../utils/module-path/module-path.utils';
import { normalizeFileName, toPosixPath } from '../utils/path/path.utils';
import { findExportName } from '../utils/export-name/export-name.utils';
import { createShim } from '../utils/shim/shim.utils';
import { getSymbolKind } from '../utils/symbol-kind/symbol-kind.utils';
import { readCustomElements, readSecurity, readSsr, readStrictEvents } from '../utils/xaendar-config/xaendar-config.utils';

/**
 * The last successful analysis of each template, keyed by its normalized path, and by the extensions it was analyzed with
 * (see {@link getAnalysisKey}).
 */
const lastAnalyses = new Map<string, TemplateAnalysis>();

/**
 * The shims registered for each template, by its normalized path, and by their name (see `createShim`): the one of its
 * current version and the one of the version a completion was last asked on. They stay in the program of the project until
 * the template is closed (see {@link removeTemplateAnalysis}).
 */
const templateShims = new Map<string, Map<string, TemplateShim>>();

/**
 * The metadata cache of each TypeScript project, with the compiler options it resolves the modules with, serialized.
 */
const metadataCaches = new Map<ProjectLanguageService, { options: string, cache: TemplateMetadataCache }>();

/**
 * Analyzes a template with a single compilation: parses it, resolves the components and directives it imports,
 * type-checks it, the tags matching the `customElements` patterns of the nearest `xaendar.json` checked like native
 * elements, the `@hydrate` and `@client` blocks rejected when that file declares no `ssr` and the names of the events
 * the elements do not declare checked unless it sets `"strictEvents": false`, the bindings of the attributes the browser
 * runs rejected unless it sets `"security": { "rejectUnsafeBindings": false }`, and registers its shim in
 * the LanguageService of its TypeScript project.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template, unsaved changes included.
 * @param components - The files of the components using the template, mapped to the names of their classes using it.
 * @param registry - The compiler extensions of the project, which parse, type-check and describe the syntax they add;
 *   without them the template is analyzed as a project without extensions does. The last successful analysis is kept for
 *   each registry, since another one gives another tree.
 * @returns The analysis, or the error preventing the template from being compiled together with the last successful analysis.
 */
export async function analyzeTemplate(templatePath: string, source: string, components: ReadonlyMap<string, readonly string[]>, registry?: ExtensionRegistry): Promise<TemplateAnalysisResult> {
  const key = getAnalysisKey(templatePath, registry);
  const result = await analyze(templatePath, source, components, 'typecheck', registry);
  if (result.analysis) {
    lastAnalyses.set(key, result.analysis);
    return result;
  }

  return { analysis: lastAnalyses.get(key), error: result.error, ast: result.ast, registry };
}

/**
 * Analyzes the version of a template a completion is asked on, closed at the offset of the completion (see
 * `getExpressionContext`): its shim is registered beside the one of the template, which keeps type-checking the
 * version being edited, and the analysis is not kept as the last successful one.
 *
 * @param templatePath - The path of the template.
 * @param source - The version of the template.
 * @param components - The files of the components using the template, mapped to the names of their classes using it.
 * @param registry - The compiler extensions of the project (see {@link analyzeTemplate}).
 * @returns The analysis, `undefined` if the version cannot be compiled.
 */
export async function analyzeCompletionTemplate(templatePath: string, source: string, components: ReadonlyMap<string, readonly string[]>, registry?: ExtensionRegistry): Promise<TemplateAnalysis | undefined> {
  return (await analyze(templatePath, source, components, 'completion', registry)).analysis;
}

/**
 * Analyzes a template with a single compilation (see {@link analyzeTemplate}), registering its shim under a name.
 *
 * @param templatePath - The path of the template.
 * @param source - The source of the template.
 * @param components - The files of the components using the template, mapped to the names of their classes using it.
 * @param shimName - The name of the shim (see `createShim`).
 * @param registry - The compiler extensions of the project.
 * @returns The analysis, or the error preventing the template from being compiled.
 */
async function analyze(templatePath: string, source: string, components: ReadonlyMap<string, readonly string[]>, shimName: string, registry?: ExtensionRegistry): Promise<TemplateAnalysisResult> {
  // TypeScript names the files of the program, the shim included, with forward slashes
  const componentFiles = new Map([...components].map(([fileName, classNames]) => [toPosixPath(fileName), classNames]));
  const templateDir = dirname(templatePath);
  startDiskReads();
  const { options, fileNames, project, cache } = getProjectContext(templateDir);
  const languageService = project.getLanguageService(options, fileNames);
  let ast: ASTNode[] | undefined;

  try {
    ast = parseTemplate(source, registry);
    const { shadowingMembers, reactiveMembers, dependencies, classes, clientOnly } = extractMembers(componentFiles, project, options, registry);
    const { imports, symbols, scoped, errors: importErrors } = await resolveImports(ast, templateDir, cache, options, registry);
    // The components and the directives of the scopes are found by their qualified selector (`legacy:acme-button`)
    const metadatas = imports.map(({ metadata }) => metadata).concat(scoped);
    const ssr = readSsr(templateDir);
    const { errors: typeCheckErrors, ...typeCheck } = await typeCheckTemplateTolerant(source, ast, metadatas, shadowingMembers, readCustomElements(templateDir), symbols, reactiveMembers, ssr && clientOnly ? undefined : ssr, readStrictEvents(templateDir), readSecurity(templateDir)?.rejectUnsafeBindings, registry);
    const shim = createShim(classes, typeCheck, project, shimName);
    keepTemplateShim(templatePath, shimName, { project, path: shim.path });

    const analysis: TemplateAnalysis = {
      templatePath,
      source,
      ast,
      imports,
      metadatas,
      symbols,
      registry,
      shadowingMembers,
      ssr,
      errors: [...importErrors, ...typeCheckErrors],
      typeCheck,
      shimPath: shim.path,
      bodyLineOffset: shim.bodyLineOffset,
      languageService,
      dependencies: new Set([...dependencies, ...metadatas.flatMap(({ modulePath }) => [normalizeFileName(modulePath), ...cache.getDependencies(modulePath)]), ...symbols.map(({ modulePath }) => normalizeFileName(modulePath)), ...findComponentTemplates(metadatas)])
    };
    return { analysis, error: undefined, ast, registry };
  } catch (error) {
    // The compiler throws its errors as `Error`s: the lexer and the parser turn the texts their states throw into a `TemplateError`
    return { analysis: undefined, error: error as Error, ast, registry };
  }
}

/**
 * Gives the key the last successful analysis of a template is kept under: its path, and the extensions it was analyzed
 * with when it has any, so that changing them (the extensions of the project loaded again) never gives the tree of a
 * template parsed with others.
 *
 * @param templatePath - The path of the template.
 * @param registry - The compiler extensions of the project.
 * @returns The key.
 */
function getAnalysisKey(templatePath: string, registry: ExtensionRegistry | undefined): string {
  const key = normalizeFileName(templatePath);
  return registry?.isEmpty === false ? `${key}\0${registry.key}` : key;
}

/**
 * Finds the templates of the components of the project a template uses, whose parts its `exportparts` read (see
 * `getComponentParts`): the template of a component of a compiled library is compiled already.
 *
 * @param metadatas - The components and directives the template uses.
 * @returns The normalized paths of their templates.
 */
function findComponentTemplates(metadatas: readonly ComponentOrDirectiveMetadata[]): string[] {
  return metadatas.flatMap(metadata => metadata.type === 'component' && !('library' in metadata) && metadata.templateUrl ? [normalizeFileName(resolve(dirname(metadata.modulePath), metadata.templateUrl))] : []);
}

/**
 * Resolves the components and directives imported by the current source of a template, read from its `@import`
 * statements, so that it works while the rest of the template cannot be parsed (e.g. while the user is typing), and the
 * ones of the scopes it imports, by their qualified selector (`legacy:acme-button`). The symbols that cannot be
 * resolved, and the namespace imports, are ignored.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @returns The metadata of the imported components and directives.
 */
export async function resolveTemplateImports(templatePath: string, source: string): Promise<ComponentOrDirectiveMetadata[]> {
  const templateDir = dirname(templatePath);
  startDiskReads();
  const { cache } = getProjectContext(templateDir);
  const metadatas = new Array<ComponentOrDirectiveMetadata>();

  const statements = parseImportStatements(source);
  for (let i = 0; i < statements.length; i++) {
    const { path, specifiers } = statements[i];
    const symbols = specifiers.filter(({ imported }) => imported !== '*');
    for (let j = 0; j < symbols.length; j++) {
      const { imported, local } = symbols[j];
      try {
        metadatas.push(await cache.getOrInsert(imported === 'default' ? local : imported, [templateDir, path]));
      } catch {
        // Not a component nor a directive: a scope proposes its own, by their qualified selector
        await pushScopeMetadatas(metadatas, cache, imported, local, templateDir, path);
      }
    }
  }

  return metadatas;
}

/**
 * Adds the components and the directives of a scope a template imports, by their qualified selector
 * (`legacy:acme-button`, see `resolveScopeMetadatas`), when the symbol is a scope.
 *
 * @param metadatas - The metadata the template imports, which receive them.
 * @param cache - The metadata cache of the project.
 * @param imported - The name the module exports the symbol with.
 * @param local - The name the template imports it with.
 * @param templateDir - The directory of the template.
 * @param path - The path of the module, as written in the `@import` statement.
 */
async function pushScopeMetadatas(metadatas: ComponentOrDirectiveMetadata[], cache: TemplateMetadataCache, imported: string, local: string, templateDir: string, path: string): Promise<void> {
  try {
    const symbol = await cache.getImport(imported, local, templateDir, path);
    if (symbol.type === 'symbol' && symbol.scope) {
      metadatas.push(...await resolveScopeMetadatas(local, symbol.scope, cache));
    }
  } catch {
    // A symbol that cannot be resolved has nothing to propose
  }
}

/**
 * Resolves the components and directives declared in a module a template imports from, the ones it could import.
 *
 * @param templatePath - The path of the template.
 * @param modulePath - The path of the module, as written in the `@import` statement.
 * @returns The metadata of the components and directives of the module, `undefined` if it cannot be resolved or read.
 */
export async function resolveModuleMetadatas(templatePath: string, modulePath: string): Promise<Array<ComponentMetadata | DirectiveMetadata> | undefined> {
  const templateDir = dirname(templatePath);
  startDiskReads();
  const { cache } = getProjectContext(templateDir);
  const metadatas = await cache.getModuleMetadatas(templateDir, modulePath);
  if (metadatas?.size) {
    return Array.from(metadatas.values());
  }
}

/**
 * Reads the components and directives declared in the files of the TypeScript project of a file.
 *
 * @param fileName - The path of a file of the project.
 * @returns The components and directives of each file declaring some, keyed by class name, `undefined` if the project declares none.
 */
export async function resolveDeclarations(fileName: string): Promise<Map<string, ReadonlyMap<string, DeclarationSummary>> | undefined> {
  const { fileNames, cache } = getProjectContext(dirname(fileName));
  return await cache.getDeclarations(fileNames);
}

/**
 * Finds the components and directives a template could import: the ones declared in the files of its TypeScript
 * project, the component the template belongs to excluded.
 *
 * @param templatePath - The path of the template.
 * @returns The declarations with the file declaring each one, `undefined` if the project declares none.
 */
export async function resolveImportCandidates(templatePath: string): Promise<ImportCandidate[] | undefined> {
  const declarations = await resolveDeclarations(templatePath);
  if (!declarations) {
    return undefined;
  }

  const templateKey = normalizeFileName(templatePath);
  const candidates = new Array<ImportCandidate>();
  for (const [fileName, metadatas] of declarations) {
    for (const metadata of metadatas.values()) {
      const isOwner = metadata.type === 'component' && !!metadata.templateUrl && normalizeFileName(resolve(dirname(fileName), metadata.templateUrl)) === templateKey;
      if (!isOwner) {
        candidates.push({ fileName, metadata });
      }
    }
  }

  return candidates.length ? candidates : undefined;
}

/**
 * Lists the exports of a module a template imports from, whatever they declare: components, directives, functions,
 * constants, enums, classes, types.
 *
 * @param templatePath - The path of the template.
 * @param modulePath - The path of the module, as written in the `@import` statement.
 * @returns The exports, `undefined` if the module cannot be resolved or is not in the program of the project.
 */
export function resolveModuleExports(templatePath: string, modulePath: string): ExportCandidate[] | undefined {
  const context = getProjectContext(dirname(templatePath));
  const fileName = resolveModulePath(dirname(templatePath), modulePath, context.options);
  return fileName ? listExports(getProgram(context), fileName) : undefined;
}

/**
 * Lists the exports of the files of the TypeScript project of a template, the ones it can import: the files that are
 * not modules to import (declarations, specs and tests) excluded.
 *
 * @param templatePath - The path of the template.
 * @returns The exports, `undefined` if the project exports nothing.
 */
export function resolveExportCandidates(templatePath: string): ExportCandidate[] | undefined {
  const context = getProjectContext(dirname(templatePath));
  const { fileNames } = context;
  const program = getProgram(context);
  let candidates: ExportCandidate[] | undefined;
  for (let i = 0; i < fileNames.length; i++) {
    const fileName = fileNames[i];
    const exported = NOT_IMPORTABLE.test(fileName) ? undefined : listExports(program, fileName);
    if (exported?.length) {
      candidates ??= new Array<ExportCandidate>();
      candidates.push(...exported);
    }
  }

  return candidates;
}

/**
 * Gives the extensions of the compiler the TypeScript project of a template, for the questions asked while it may not compile
 * (its completions): the program of the project, asked for when an extension reads it.
 *
 * @param templatePath - The path of the template.
 * @returns The project.
 */
export function getTemplateProject(templatePath: string): ExtensionProject {
  return createExtensionProject(typescript, () => getProgram(getProjectContext(dirname(templatePath))));
}

/**
 * Forgets the last successful analysis of a template and takes its shims out of the program of its project, e.g. when it
 * is closed: the analyses made of it before cannot be asked anything more.
 *
 * @param templatePath - The path of the template.
 */
export function removeTemplateAnalysis(templatePath: string): void {
  const key = normalizeFileName(templatePath);
  for (const analysisKey of lastAnalyses.keys()) {
    // Under the extensions it was analyzed with, each one
    if (analysisKey === key || analysisKey.startsWith(`${key}\0`)) {
      lastAnalyses.delete(analysisKey);
    }
  }

  const shims = templateShims.get(key);
  if (shims) {
    templateShims.delete(key);
    for (const shim of shims.values()) {
      removeTemplateShim(shim);
    }
  }
}

/**
 * Records a shim registered for a template, in place of the one it had under the same name, which is removed when it is
 * another file: the component was renamed or moved, or the template belongs to another project.
 *
 * @param templatePath - The path of the template.
 * @param name - The name of the shim.
 * @param shim - The shim.
 */
function keepTemplateShim(templatePath: string, name: string, shim: TemplateShim): void {
  const key = normalizeFileName(templatePath);
  let shims = templateShims.get(key);
  if (!shims) {
    shims = new Map();
    templateShims.set(key, shims);
  }

  const previous = shims.get(name);
  shims.set(name, shim);
  if (previous) {
    removeTemplateShim(previous);
  }
}

/**
 * Takes a shim a template no longer needs out of the program of its project, unless a template has it: a shim is named
 * after the component, whose class may have just been given another template.
 *
 * @param shim - The shim.
 */
function removeTemplateShim({ project, path }: TemplateShim): void {
  for (const shims of templateShims.values()) {
    for (const shim of shims.values()) {
      if (shim.path === path && shim.project === project) {
        return;
      }
    }
  }

  project.removeVirtualFile(path);
}

/**
 * Discards the metadata extracted from a file by every project, e.g. when it changes.
 *
 * @param fileName - The path of the file.
 */
export function invalidateTemplateMetadata(fileName: string): void {
  startDiskReads();
  for (const { cache } of metadataCaches.values()) {
    cache.invalidate(fileName);
  }
}

/**
 * Finds the TypeScript project of a template, read once for each request of the editor, with the options it is compiled
 * with and the metadata cache of its components, created again when the options change.
 *
 * @param templateDir - The directory of the template.
 * @returns The options and the files of the project, the project itself and its metadata cache.
 */
function getProjectContext(templateDir: string): { options: CompilerOptions, fileNames: string[], project: ProjectLanguageService, cache: TemplateMetadataCache } {
  const { options, fileNames, configPath } = readProjectConfig(templateDir);
  const project = getProjectLanguageService(configPath);
  const serialized = JSON.stringify(options);
  let entry = metadataCaches.get(project);
  if (entry?.options !== serialized) {
    // Other options (e.g. a `paths` alias added) resolve the modules differently: what was read under the former ones is dropped
    entry = { options: serialized, cache: new TemplateMetadataCache(options) };
    metadataCaches.set(project, entry);
  }

  return { options, fileNames, project, cache: entry.cache };
}

/**
 * Returns the program of a TypeScript project.
 *
 * @param context - The project, its options and its files (see {@link getProjectContext}).
 * @returns The program.
 */
function getProgram({ options, fileNames, project }: ReturnType<typeof getProjectContext>): Program {
  return project.getLanguageService(options, fileNames).getProgram()!;
}

/**
 * Lists the exports of a file of a program.
 *
 * @param program - The program.
 * @param fileName - The path of the file.
 * @returns The exports, `undefined` if the file is not in the program or is not a module.
 */
function listExports(program: Program, fileName: string): ExportCandidate[] | undefined {
  const sourceFile = program.getSourceFile(fileName);
  const checker = program.getTypeChecker();
  const moduleSymbol = sourceFile && checker.getSymbolAtLocation(sourceFile);
  return moduleSymbol && checker.getExportsOfModule(moduleSymbol).map((symbol): ExportCandidate => ({ fileName, name: symbol.name, kind: getSymbolKind(checker, symbol) }));
}

/**
 * Extracts the members of the classes of the components using a template that change how it is compiled, and
 * registers the files of the components in the project, so that their shim can import them.
 *
 * @param components - The files of the components, mapped to the names of their classes.
 * @param project - The language service of the project.
 * @param compilerOptions - The options of the project.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns The members named like a global identifier, the members that can read a signal, the files read to resolve
 *   them, components included, the classes of each file with the names it exports them as, for the shim, and whether the
 *   server renders none of them (`ssr: { render: false }`).
 */
function extractMembers(components: ReadonlyMap<string, readonly string[]>, project: ProjectLanguageService, compilerOptions: CompilerOptions, registry: ExtensionRegistry | undefined): { shadowingMembers: string[], reactiveMembers: string[], dependencies: string[], classes: Map<string, ShimClass[]>, clientOnly: boolean } {
  const classesOfFiles = new Map<string, ShimClass[]>();
  const shadowingMembers = new Set<string>();
  const reactiveMembers = new Set<string>();
  const dependencies = new Set<string>();
  let declared = false;
  let clientOnly = true;

  for (const [fileName, classNames] of components) {
    project.registerRealFile(fileName);
    dependencies.add(normalizeFileName(fileName));

    const sourceFile = createSourceFile(fileName, readDocument(fileName) ?? '', ScriptTarget.Latest, true);
    const classes = sourceFile.statements.filter((statement): statement is ClassDeclarationWithName => isClassDeclaration(statement) && !!statement.name && classNames.includes(statement.name.text));
    const declarations = getWebComponentDeclarations(sourceFile);
    for (let i = 0; i < declarations.length; i++) {
      const { klass, decorator } = declarations[i];
      if (classNames.includes(klass.name.text)) {
        declared = true;
        clientOnly &&= !rendersOnServer(decorator);
      }
    }

    // A class the file no longer declares is imported by its name, which TypeScript reports
    classesOfFiles.set(fileName, classNames.map(name => {
      const klass = classes.find(declaration => declaration.name.text === name);
      return { name, exportName: (klass && findExportName(sourceFile, klass)) ?? name };
    }));
    for (let i = 0; i < classes.length; i++) {
      const members = extractComponentMembers(sourceFile, classes[i], compilerOptions, registry);
      for (let j = 0; j < members.shadowingMembers.length; j++) {
        shadowingMembers.add(members.shadowingMembers[j]);
      }

      for (let j = 0; j < members.reactiveMembers.length; j++) {
        reactiveMembers.add(members.reactiveMembers[j]);
      }

      for (let j = 0; j < members.dependencies.length; j++) {
        dependencies.add(normalizeFileName(members.dependencies[j]));
      }
    }
  }

  return { shadowingMembers: [...shadowingMembers], reactiveMembers: [...reactiveMembers], dependencies: [...dependencies], classes: classesOfFiles, clientOnly: declared && clientOnly };
}

/**
 * Resolves what a template imports, going on after the specifiers it cannot resolve: the components and the directives,
 * and the other symbols, whose exports TypeScript checks through the type-check code.
 *
 * @param ast - The top-level nodes of the template.
 * @param templateDir - The directory of the template, the `@import` paths are relative to.
 * @param cache - The metadata cache of the project.
 * @param options - The options of the project, which drive how the paths that are not relative are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns The imported components and directives, the other imported symbols, the components and the directives of
 *   the scopes imported, found by their qualified selector, and a `TemplateError` for each module that cannot be found
 *   (on its path) and for each specifier that cannot be resolved (on its name), a scope included.
 */
async function resolveImports(ast: readonly ASTNode[], templateDir: string, cache: TemplateMetadataCache, options: CompilerOptions, registry: ExtensionRegistry | undefined): Promise<{ imports: TemplateImport[], symbols: SymbolImport[], scoped: ComponentOrDirectiveMetadata[], errors: TemplateError[] }> {
  const imports = new Array<TemplateImport>();
  const symbols = new Array<SymbolImport>();
  const scoped = new Array<ComponentOrDirectiveMetadata>();
  const errors = new Array<TemplateError>();
  const importNodes = ast.filter((node): node is ImportNode => node.type === ASTNodeType.Import);

  for (let i = 0; i < importNodes.length; i++) {
    const node = importNodes[i];
    if (!resolveModulePath(templateDir, node.path, options)) {
      const message = `Cannot find module "${node.path}"`;
      errors.push(new TemplateError(message, node.pathSpan, message));
      continue;
    }

    const { specifiers } = node;
    for (let j = 0; j < specifiers.length; j++) {
      const specifier = specifiers[j];
      try {
        const imported = await cache.getImport(specifier.imported, specifier.local, templateDir, node.path, registry);
        if (imported.type === 'symbol') {
          symbols.push(Object.assign({}, specifier, imported));
          if (imported.scope) {
            scoped.push(...await resolveScopeMetadatas(specifier.local, imported.scope, cache));
          }
        } else {
          imports.push({ node, specifier, metadata: imported });
        }
      } catch (error) {
        const { message } = error as Error;
        errors.push(new TemplateError(message, specifier.importedSpan, message));
      }
    }
  }

  return { imports, symbols, scoped, errors };
}
