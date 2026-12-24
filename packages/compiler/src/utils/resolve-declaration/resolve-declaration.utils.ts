import { readFileSync, statSync } from 'node:fs';
import { ClassDeclaration, ClassElement, CompilerOptions, createModuleResolutionCache, createSourceFile, Declaration, Expression, FunctionDeclaration, Identifier, ImportDeclaration, isClassDeclaration, isConstructorDeclaration, isExportAssignment, isExportDeclaration, isIdentifier, isImportDeclaration, isNamedExports, isNamedImports, isNamespaceImport, isParameterPropertyDeclaration, isPropertyAccessExpression, isStringLiteral, isStringLiteralLike, ModuleKind, ModuleResolutionCache, ModuleResolutionKind, ParameterPropertyDeclaration, resolveModuleName, ScriptTarget, SourceFile, SyntaxKind, sys } from 'typescript';
import type { CachedSourceFile } from '../../types/cached-source-file.type';
import type { DeclarationFinder } from '../../types/declaration-finder.type';
import type { ResolutionContext } from '../../types/resolution-context.type';
import type { ResolvedClass } from '../../types/resolved-class.type';
import type { ResolvedDeclaration } from '../../types/resolved-declaration.type';

/**
 * Module resolution used when the caller doesn't supply the project compiler
 * options: honours `package.json` "types"/"typings"/"exports" and extensionless
 * relative specifiers, like the bundlers Xaendar components are built with.
 */
export const DEFAULT_COMPILER_OPTIONS: CompilerOptions = {
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler
};

/**
 * The modules whose exports the compiler knows by name: the runtime of the components, and the signals it is built on.
 */
const RUNTIME_MODULES: ReadonlySet<string> = new Set(['@xaendar/core', '@xaendar/reactivity']);

/**
 * Finds the class declarations of a file: the base classes of a component.
 */
const CLASS_FINDER: DeclarationFinder<ClassDeclaration> = {
  local: (statement, localName) => isClassDeclaration(statement) && statement.name?.text === localName ? statement : undefined,
  exported: (statement, exportedName) => isClassDeclaration(statement) && isExportedAs(statement, exportedName) ? statement : undefined
};

/**
 * Parsed files declaring the resolved declarations, keyed by path. Components usually share the same
 * bases (at least `CustomElement`), so each file is parsed once and
 * reparsed only when its modification time or size changes.
 */
const sourceFileCache = new Map<string, CachedSourceFile>();

/**
 * Whether the files are checked once and the modules resolved once, until a change of the files is reported (see
 * {@link cacheDeclarationFiles}).
 */
let cachesFiles = false;

/**
 * The files of {@link sourceFileCache} checked since the last change reported, read without asking the disk whether they
 * changed while the files are cached (see {@link cacheDeclarationFiles}).
 */
const checkedFiles = new Set<string>();

/**
 * The cache of the module resolutions of each compiler options, while the files are cached (see
 * {@link cacheDeclarationFiles}), until a change of the files is reported.
 */
let moduleResolutionCaches = new WeakMap<CompilerOptions, ModuleResolutionCache>();

/**
 * Checks the files declaring the resolved declarations once, and resolves each module once, until a change of the files
 * is reported with {@link invalidateDeclarationFiles}: for a caller told of every change of the files it depends on, as
 * the build tools are by the watcher of Vite (nothing changes during a build). After a change reported, every file is
 * checked and every module resolved again, so that a package installed meanwhile is found too.
 *
 * N.B. Deliberate, for speed: resolving a module probes the disk for every extension, folder and `package.json` it may
 * lead to, and every read of a parsed file asked the disk whether it changed. Done again for every import of the bases
 * and the barrels of every component, they took hundreds of thousands of `stat` calls in the build of the site. Do not
 * ask the disk again without a change reported.
 */
export function cacheDeclarationFiles(): void {
  cachesFiles = true;
}

/**
 * Forgets which files were checked and how the modules were resolved (see {@link cacheDeclarationFiles}): a file was
 * created, changed or deleted.
 */
export function invalidateDeclarationFiles(): void {
  checkedFiles.clear();
  moduleResolutionCaches = new WeakMap();
}

/**
 * Resolves the file a module specifier leads to from a file, as TypeScript does, with the cache of the resolutions while
 * the files are cached (see {@link cacheDeclarationFiles}).
 *
 * @param moduleName - The module specifier, e.g. `./base` or `@scope/package`.
 * @param containingFile - The path of the file importing the module.
 * @param compilerOptions - The compiler options driving the resolution.
 * @returns The path of the file, or `undefined` if the module cannot be resolved.
 */
export function resolveModulePath(moduleName: string, containingFile: string, compilerOptions: CompilerOptions): string | undefined {
  const cache = cachesFiles ? getModuleResolutionCache(compilerOptions) : undefined;
  return resolveModuleName(moduleName, containingFile, compilerOptions, sys, cache).resolvedModule?.resolvedFileName;
}

/**
 * Resolves the class a class directly extends, through imports, namespace imports and re-exports,
 * with a resolution state of its own.
 *
 * @param klass - The class whose base class is resolved, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the module declaring the base class is resolved.
 * @returns The base class with the file declaring it, or `undefined` when the class extends nothing
 *   or its base class can't be resolved.
 */
export function resolveBaseClassOf(klass: ResolvedClass, compilerOptions = DEFAULT_COMPILER_OPTIONS): ResolvedClass | undefined {
  return resolveBaseClass(klass, { compilerOptions, dependencies: new Set(), visitedClasses: new Set() });
}

/**
 * Finds the files the inheritance chain of a class is read from: the ones declaring its base classes and the modules
 * re-exporting them on the way, declaration files included. A change to one of them changes what the class inherits,
 * its inputs and outputs as much as its members.
 *
 * @param klass - The class, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The files, the one of the class left out.
 */
export function findInheritanceFiles(klass: ResolvedClass, compilerOptions = DEFAULT_COMPILER_OPTIONS): string[] {
  const context: ResolutionContext = { compilerOptions, dependencies: new Set(), visitedClasses: new Set() };
  let current: ResolvedClass | undefined = klass;
  // A circular inheritance ends at the first class walked again
  while (current && !context.visitedClasses.has(current.declaration)) {
    context.visitedClasses.add(current.declaration);
    current = resolveBaseClass(current, context);
  }

  context.dependencies.delete(klass.sourceFile.fileName);
  return [...context.dependencies];
}

/**
 * Resolves the class an expression of a file refers to, through imports, namespace imports and re-exports,
 * with a resolution state of its own: the directive a `hostDirectives` entry of a component names.
 *
 * @param sourceFile - The file containing the expression.
 * @param expression - The expression referring to the class: a name (`Tooltip`) or a member of a namespace import (`ns.Tooltip`).
 * @param compilerOptions - Project compiler options, driving how the module declaring the class is resolved.
 * @returns The class with the file declaring it, or `undefined` when it can't be resolved.
 */
export function resolveClassReference(sourceFile: SourceFile, expression: Expression, compilerOptions = DEFAULT_COMPILER_OPTIONS): ResolvedClass | undefined {
  return resolveReference(sourceFile, expression, CLASS_FINDER, { compilerOptions, dependencies: new Set(), visitedClasses: new Set() }, new Set());
}

/**
 * Resolves the class a module exports under a name, following its re-exports to the file declaring it: the component or
 * the directive a template imports from a barrel (`export * from './card'`, `export { Card as Tile } from './card'`, a
 * class imported and exported again), with a resolution state of its own.
 *
 * @example
 * // barrel.ts: export * from './card/card.xd.component';
 * resolveExportedClass('/src/barrel.ts', 'CardComponent');  // the class of /src/card/card.xd.component.ts
 *
 * @param fileName - Path of the file of the module.
 * @param exportedName - The name the class is exported as, `'default'` for the default export.
 * @param compilerOptions - Project compiler options, driving how the modules it re-exports are resolved.
 * @returns The class with the file declaring it, `undefined` when the module exports no class under that name.
 */
export function resolveExportedClass(fileName: string, exportedName: string, compilerOptions = DEFAULT_COMPILER_OPTIONS): ResolvedClass | undefined {
  return resolveModuleExport(fileName, exportedName, CLASS_FINDER, { compilerOptions, dependencies: new Set(), visitedClasses: new Set() });
}

/**
 * Resolves the class `klass` directly extends, if any.
 *
 * @param klass - The class whose base class is resolved.
 * @param context - State of the current extraction.
 * @returns The base class with the file declaring it, or `undefined` when
 *   `klass` extends nothing or its base class can't be resolved.
 */
export function resolveBaseClass({ sourceFile, declaration }: ResolvedClass, context: ResolutionContext): ResolvedClass | undefined {
  const expression = getBaseClassExpression(declaration);
  if (!expression) {
    return;
  }

  return resolveReference(sourceFile, expression, CLASS_FINDER, context, new Set());
}

/**
 * Returns the expression of the `extends` clause of `declaration`.
 *
 * @param declaration - The class declaration to inspect.
 * @returns The extended expression, or `undefined` when the class extends nothing.
 */
export function getBaseClassExpression(declaration: ClassDeclaration): Expression | undefined {
  const extendsClause = declaration.heritageClauses?.find(clause => clause.token === SyntaxKind.ExtendsKeyword);
  return extendsClause?.types[0].expression;
}

/**
 * Lists the members of a class, the parameter properties of a constructor (`constructor(public name = 'x')`) in place of
 * it: they declare members of the instances as fields do.
 *
 * @param declaration - The class declaration to inspect.
 * @returns The members, in declaration order.
 */
export function getClassMembers(declaration: ClassDeclaration): (ClassElement | ParameterPropertyDeclaration)[] {
  return declaration.members.flatMap<ClassElement | ParameterPropertyDeclaration>(member => isConstructorDeclaration(member) ? member.parameters.filter(parameter => isParameterPropertyDeclaration(parameter, member)) : [member]);
}

/**
 * Finds the export of `@xaendar/core` or of `@xaendar/reactivity` an identifier reads, through the named imports of its file (`CustomElement`,
 * `customElementOf`, also when imported under another name).
 *
 * @param identifier - The identifier.
 * @param sourceFile - The file of the identifier.
 * @returns The name of the export, `undefined` when the identifier does not read one.
 */
export function getCoreImport({ text }: Identifier, sourceFile: SourceFile): string | undefined {
  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    if (isImportDeclaration(statement) && isStringLiteral(statement.moduleSpecifier) && RUNTIME_MODULES.has(statement.moduleSpecifier.text)) {
      const bindings = statement.importClause?.namedBindings;
      const element = bindings && isNamedImports(bindings) ? bindings.elements.find(({ name }) => name.text === text) : undefined;
      if (element) {
        return (element.propertyName ?? element.name).text;
      }
    }
  }

  return undefined;
}

/**
 * Reads the names of a decorator of `@xaendar/core` as exported, through the imports of its file: `Prop.required` of
 * `Property as Prop` reads `['Property', 'required']`, `xd.Query.contentTemplate` of `import * as xd` reads
 * `['Query', 'contentTemplate']`. A name not imported from `@xaendar/core` is read as written.
 *
 * @param expression - The expression called by the decorator.
 * @param sourceFile - The file of the decorator.
 * @returns The names, `undefined` for an expression that is neither a name nor a property access on one.
 */
export function readDecoratorPath(expression: Expression, sourceFile: SourceFile): string[] | undefined {
  if (isIdentifier(expression)) {
    return [getCoreImport(expression, sourceFile) ?? expression.text];
  }

  if (!isPropertyAccessExpression(expression)) {
    return undefined;
  }

  const { expression: object, name } = expression;
  if (isIdentifier(object) && isCoreNamespace(object, sourceFile)) {
    return [name.text];
  }

  const path = readDecoratorPath(object, sourceFile);
  return path && [...path, name.text];
}

/**
 * Tells whether an identifier is a namespace import of `@xaendar/core` (`import * as xd from '@xaendar/core'`).
 *
 * @param identifier - The identifier.
 * @param sourceFile - The file of the identifier.
 * @returns `true` for such a namespace.
 */
function isCoreNamespace({ text }: Identifier, sourceFile: SourceFile): boolean {
  return sourceFile.statements.some(statement => {
    const bindings = isImportDeclaration(statement) && isStringLiteral(statement.moduleSpecifier) && RUNTIME_MODULES.has(statement.moduleSpecifier.text) ? statement.importClause?.namedBindings : undefined;
    return !!bindings && isNamespaceImport(bindings) && bindings.name.text === text;
  });
}

/**
 * Resolves the declaration an expression of `sourceFile` refers to: a local name
 * (`Base`, `count`) or a member of a namespace import (`ns.Base`, `store.count`).
 *
 * @param sourceFile - The file containing the expression.
 * @param expression - The expression referring to the declaration.
 * @param finder - Finds the declarations of the searched kind.
 * @param context - State of the current extraction.
 * @param visitedExports - Exports already visited while resolving the declaration,
 *   to stop on circular re-exports.
 * @returns The declaration with the file declaring it, or `undefined` if it can't be resolved.
 */
export function resolveReference<D extends Declaration>(sourceFile: SourceFile, expression: Expression, finder: DeclarationFinder<D>, context: ResolutionContext, visitedExports: Set<string>): ResolvedDeclaration<D> | undefined {
  // class Cmp extends Base {}
  if (isIdentifier(expression)) {
    return resolveLocal(sourceFile, expression.text, finder, context, visitedExports);
  }

  /* 
    import * as ns from './base'; 
    class Cmp extends ns.Base {}
  */
  if (isPropertyAccessExpression(expression) && isIdentifier(expression.expression)) {
    const importDeclaration = findNamespaceImport(sourceFile, expression.expression.text);
    if (importDeclaration) {
      return resolveImported(sourceFile, importDeclaration.moduleSpecifier, expression.name.text, finder, context, visitedExports);
    }
  }
}

/**
 * Resolves the declaration bound to `localName` in the scope of `sourceFile`:
 * either declared in the file itself, or imported into it.
 *
 * @param sourceFile - The file in whose scope `localName` is looked up.
 * @param localName - The local name the declaration is bound to.
 * @param finder - Finds the declarations of the searched kind.
 * @param context - State of the current extraction.
 * @param visitedExports - Exports already visited while resolving the declaration,
 *   to stop on circular re-exports.
 * @returns The declaration with the file declaring it, or `undefined` if it can't be resolved.
 */
function resolveLocal<D extends Declaration>(sourceFile: SourceFile, localName: string, finder: DeclarationFinder<D>, context: ResolutionContext, visitedExports: Set<string>): ResolvedDeclaration<D> | undefined {
  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    // class Base {} / const count = ...
    const declaration = finder.local(statement, localName);
    if (declaration) {
      return { sourceFile, declaration };
    }

    /* 
      import Base from './base';
      import { Base } from './base';
      import { Other as Base } from './base'
    */
    if (isImportDeclaration(statement)) {
      const importedName = getImportedName(statement, localName);
      if (importedName) {
        return resolveImported(sourceFile, statement.moduleSpecifier, importedName, finder, context, visitedExports);
      }
    }
  }
}

/**
 * Returns the name exported by the imported module under which `localName`
 * is imported by `importDeclaration`, if it's imported there at all.
 *
 * @param importDeclaration - The import declaration to inspect.
 * @param localName - The local name to look for among the imported bindings.
 * @returns The imported name (`'default'` for a default import), or `undefined`
 *   when `localName` isn't imported by `importDeclaration`.
 */
function getImportedName(importDeclaration: ImportDeclaration, localName: string): string | undefined {
  // import Base from './base'
  const importClause = importDeclaration.importClause;
  if (importClause?.name?.text === localName) {
    return 'default';
  }

  /* 
    import { Base } from './base';
    import { Other as Base } from './base'
  */
  const namedBindings = importClause?.namedBindings;
  if (namedBindings && isNamedImports(namedBindings)) {
    const element = namedBindings.elements.find(el => el.name.text === localName);
    return element && (element.propertyName ?? element.name).text;
  }

  // import * as ns from './base' (handled by findNamespaceImport) / unrelated import
  return;
}

/**
 * Finds the namespace import (`import * as namespace from '...'`) binding `namespace`.
 *
 * @param sourceFile - The file to search.
 * @param namespace - The local name of the namespace.
 * @returns The import declaration, or `undefined` if there's none.
 */
function findNamespaceImport(sourceFile: SourceFile, namespace: string): ImportDeclaration | undefined {
  return sourceFile.statements.find((statement): statement is ImportDeclaration => {
    const namedBindings = isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined;
    return !!namedBindings && isNamespaceImport(namedBindings) && namedBindings.name.text === namespace;
  });
}

/**
 * Resolves the declaration exported as `exportedName` by the module `moduleSpecifier`
 * refers to, when imported from `sourceFile`.
 *
 * @param sourceFile - The file importing the module.
 * @param moduleSpecifier - The module specifier of the import or re-export.
 * @param exportedName - The name the declaration is exported as.
 * @param finder - Finds the declarations of the searched kind.
 * @param context - State of the current extraction.
 * @param visitedExports - Exports already visited while resolving the declaration,
 *   to stop on circular re-exports.
 * @returns The declaration with the file declaring it, or `undefined` if it can't be resolved.
 */
function resolveImported<D extends Declaration>(sourceFile: SourceFile, moduleSpecifier: Expression, exportedName: string, finder: DeclarationFinder<D>, context: ResolutionContext, visitedExports: Set<string>): ResolvedDeclaration<D> | undefined {
  // import { Base } from someVariable (not statically resolvable)
  if (!isStringLiteralLike(moduleSpecifier)) {
    return;
  }

  // import { Base } from './base' / from '@scope/pkg' (unresolvable modules and unreadable files yield undefined)
  const resolvedFileName = resolveModulePath(moduleSpecifier.text, sourceFile.fileName, context.compilerOptions);
  const moduleSourceFile = resolvedFileName && getSourceFile(resolvedFileName, context);
  return moduleSourceFile ? resolveExported(moduleSourceFile, exportedName, finder, context, visitedExports) : undefined;
}

/**
 * Resolves the declaration a module exports as `exportedName`, following re-exports to the file actually declaring it.
 *
 * @param fileName - Path of the file of the module.
 * @param exportedName - The name the declaration is exported as, `'default'` for the default export.
 * @param finder - Finds the declarations of the searched kind.
 * @param context - State of the current resolution.
 * @returns The declaration with the file declaring it, or `undefined` if it can't be resolved.
 */
export function resolveModuleExport<D extends Declaration>(fileName: string, exportedName: string, finder: DeclarationFinder<D>, context: ResolutionContext): ResolvedDeclaration<D> | undefined {
  const sourceFile = getSourceFile(fileName, context);
  return sourceFile && resolveExported(sourceFile, exportedName, finder, context, new Set());
}

/**
 * Resolves the declaration exported by `sourceFile` as `exportedName`, following
 * re-exports to the file actually declaring it.
 *
 * @param sourceFile - The module exporting the declaration.
 * @param exportedName - The name the declaration is exported as.
 * @param finder - Finds the declarations of the searched kind.
 * @param context - State of the current extraction.
 * @param visitedExports - Exports already visited while resolving the declaration,
 *   to stop on circular re-exports.
 * @returns The declaration with the file declaring it, or `undefined` if it can't be resolved.
 */
function resolveExported<D extends Declaration>(sourceFile: SourceFile, exportedName: string, finder: DeclarationFinder<D>, context: ResolutionContext, visitedExports: Set<string>): ResolvedDeclaration<D> | undefined {
  // Guards against circular re-exports
  const key = `${sourceFile.fileName}#${exportedName}`;
  if (visitedExports.has(key)) {
    return;
  }
  visitedExports.add(key);

  const wildcardSpecifiers = new Array<Expression>();
  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    /*
      export class X {}
      export default class X {}
      export const x = ...
    */
    const declaration = finder.exported(statement, exportedName);
    if (declaration) {
      return { sourceFile, declaration };
    }

    // class X {}; export default X;
    if (isExportAssignment(statement) && !statement.isExportEquals && exportedName === 'default' && isIdentifier(statement.expression)) {
      return resolveLocal(sourceFile, statement.expression.text, finder, context, visitedExports);
    }

    if (isExportDeclaration(statement)) {
      const { exportClause, moduleSpecifier } = statement;

      // export * from './x'
      if (!exportClause && moduleSpecifier) {
        wildcardSpecifiers.push(moduleSpecifier);
      }

      /* 
        export { Y as X } from './y'
        export { Y as X }
      */
      if (exportClause && isNamedExports(exportClause)) {
        const element = exportClause.elements.find(el => el.name.text === exportedName);
        if (element) {
          const name = (element.propertyName ?? element.name).text;
          return moduleSpecifier
            ? resolveImported(sourceFile, moduleSpecifier, name, finder, context, visitedExports)
            : resolveLocal(sourceFile, name, finder, context, visitedExports);
        }
      }
    }
  }

  // `export *` never re-exports the default export
  if (exportedName === 'default') {
    return;
  }

  // export * from './x' (first module exporting the name wins)
  for (let i = 0; i < wildcardSpecifiers.length; i++) {
    const moduleSpecifier = wildcardSpecifiers[i];
    const resolved = resolveImported(sourceFile, moduleSpecifier, exportedName, finder, context, visitedExports);
    if (resolved) {
      return resolved;
    }
  }

  return;
}

/**
 * Checks whether `declaration` is the class or the function exported as `exportedName`.
 *
 * @param declaration - The class or function declaration to check.
 * @param exportedName - The exported name, `'default'` for the default export.
 * @returns `true` if the declaration is exported under that name.
 */
export function isExportedAs(declaration: ClassDeclaration | FunctionDeclaration, exportedName: string): boolean {
  const isDefault = !!declaration.modifiers?.some(modifier => modifier.kind === SyntaxKind.DefaultKeyword);
  // export default class X {}, export default function x() {}
  if (exportedName === 'default') {
    return isDefault;
  }

  /*
    export class X {}: a class declared without export, or exported as default, is not exported by its name (the
    `export { X }` naming it is followed apart); a declaration file exports its declarations without the keyword
  */
  const exported = declaration.getSourceFile().isDeclarationFile || !!declaration.modifiers?.some(modifier => modifier.kind === SyntaxKind.ExportKeyword);
  return exported && !isDefault && declaration.name?.text === exportedName;
}

/**
 * Returns the parsed `fileName`, reusing the cached parse while the file is
 * unchanged, and records it as a dependency of the current extraction. While the files are cached (see
 * {@link cacheDeclarationFiles}), a file checked since the last change reported is not checked again.
 *
 * @param fileName - Path of the file to parse.
 * @param context - State of the current extraction.
 * @returns The parsed file, or `undefined` if it can't be read.
 */
function getSourceFile(fileName: string, context: ResolutionContext): SourceFile | undefined {
  const cached = sourceFileCache.get(fileName);
  let sourceFile: SourceFile;
  if (cached && checkedFiles.has(fileName)) {
    sourceFile = cached.sourceFile;
  } else {
    try {
      const { mtimeMs, size } = statSync(fileName);
      // Unchanged file: reuse the cached parse
      if (cached?.modifiedTime === mtimeMs && cached.size === size) {
        sourceFile = cached.sourceFile;
      } else {
        // New or modified file: parse it again
        sourceFile = createSourceFile(fileName, readFileSync(fileName, 'utf-8'), ScriptTarget.Latest, true);
        sourceFileCache.set(fileName, { modifiedTime: mtimeMs, size, sourceFile });
      }
    } catch {
      // Missing or unreadable file
      return undefined;
    }

    if (cachesFiles) {
      checkedFiles.add(fileName);
    }
  }

  context.dependencies.add(fileName);
  return sourceFile;
}

/**
 * Returns the cache of the module resolutions made with some compiler options, created on first use.
 *
 * @param compilerOptions - The compiler options.
 * @returns The cache.
 */
function getModuleResolutionCache(compilerOptions: CompilerOptions): ModuleResolutionCache {
  let cache = moduleResolutionCaches.get(compilerOptions);
  if (!cache) {
    // The paths are kept as written: on a file system ignoring the case, two spellings of a path only share less
    cache = createModuleResolutionCache(process.cwd(), fileName => fileName, compilerOptions);
    moduleResolutionCaches.set(compilerOptions, cache);
  }

  return cache;
}

/**
 * Clears the cache of the parsed files, e.g. on dev server shutdown, with the files checked and the modules resolved.
 */
export function clearSourceFileCache(): void {
  sourceFileCache.clear();
  invalidateDeclarationFiles();
}