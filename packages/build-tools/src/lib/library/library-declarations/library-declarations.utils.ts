import { mkdirSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix } from 'node:path';
import { type Bundle, createPrinter, isExportDeclaration, isImportDeclaration, isImportTypeNode, isLiteralTypeNode, isSourceFile, isStringLiteral, type Node, type Program, resolveModuleName, type SourceFile, sys, transform, type TransformationContext, type TransformerFactory, visitEachChild } from 'typescript';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { DeclarationImports } from '../../types/declaration-imports.type';
import type { DeclarationsRewrite } from '../../types/declarations-rewrite.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { formatTypeDiagnostics } from '../../utils/type-check/type-check.utils';
import { addXaendarPackage } from '../xaendar-packages/xaendar-packages.utils';

/**
 * The declaration files, which a library imports from the packages it depends on, or writes by hand.
 */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * The path of a module that is not one of a package: relative, absolute, or of the `imports` of the `package.json`.
 */
const LOCAL_SPECIFIER = /^[./#]/;

/**
 * The package of the types of the modules of Node.
 */
const NODE_TYPES = '@types/node';

/**
 * Checks that TypeScript can emit the declarations of a library: called before anything is written, since the build
 * empties the folder of the package first, and a failure afterwards would leave half a package in place of the one
 * built before.
 *
 * @param program - The program of the library.
 * @throws If the options lead TypeScript to files outside of the folder of the entry, or it cannot write the type of
 *   an export (a name another module does not export, a type of a package the library does not depend on).
 */
export function checkLibraryDeclarations(program: Program): void {
  const diagnostics = program.getOptionsDiagnostics().concat(program.getDeclarationDiagnostics());
  if (diagnostics.length) {
    throw new XaendarPluginError(formatTypeDiagnostics(diagnostics));
  }
}

/**
 * Emits the declarations of a library into the folder of its build (see `createLibraryProgram`), where they keep the
 * paths of its modules: the paths their imports and `import()` types lead to a module of the library through are
 * written relative to the declaration, with the extension of the JavaScript of the build (`./card/card.xd.component.js`),
 * so that neither the aliases of the `paths` of `tsconfig.json`, which an application does not have, nor a path without
 * extension, which `nodenext` does not resolve, reach the application. The declaration files of the library, written by
 * hand, which TypeScript does not emit, are written beside them, their paths rewritten the same way: the declarations
 * and the types of the manifest may read them. Each one is a `.d.ts` file, the one of a `.mts` module too, as its
 * JavaScript is a `.js` one. The packages they import are recorded, as a type-only import (`@xaendar/types`) leaves no
 * import in the code the builds read (see {@link collectTypePackages}).
 *
 * The library is checked first (see {@link checkLibraryDeclarations}).
 *
 * @param program - The program of the library.
 * @param analysis - What the build reads of the sources of the library.
 * @param xaendarPackages - The packages of Xaendar the library imports, filled.
 * @returns The other packages an application reading the types of the library needs.
 * @throws If TypeScript reports an error emitting them.
 */
export function emitLibraryDeclarations(program: Program, { base, entries }: Pick<LibraryAnalysis, 'base' | 'entries'>, xaendarPackages: Set<string>): Set<string> {
  const rewrite: DeclarationsRewrite = { program, base, declarationFiles: new Set(), imports: new Map() };
  const sourceFiles = program.getSourceFiles();
  for (let i = 0; i < sourceFiles.length; i++) {
    const fileName = toPosixPath(sourceFiles[i].fileName);
    if (sourceFiles[i].isDeclarationFile && fileName.startsWith(`${base}/`)) {
      rewrite.declarationFiles.add(fileName);
    }
  }

  const transformer = createSpecifierTransformer(rewrite);
  const { diagnostics: emitted } = program.emit(undefined, writeDeclaration, undefined, true, { afterDeclarations: [transformer] });
  if (emitted.length) {
    throw new XaendarPluginError(formatTypeDiagnostics(emitted));
  }

  writeDeclarationFiles(rewrite, transformer);
  return collectTypePackages(rewrite.imports, Object.values(entries), xaendarPackages);
}

/**
 * Collects the packages the declarations of a library import, from the modules its package exports to the ones they
 * import in turn: the program holds the specs of the library and their helpers too, whose declarations nobody reads.
 *
 * @param imports - What the declarations of each module import.
 * @param entries - The entries of the build, by absolute path.
 * @param xaendarPackages - The packages of Xaendar the library imports, filled.
 * @returns The names of the other packages.
 */
function collectTypePackages(imports: ReadonlyMap<string, DeclarationImports>, entries: readonly string[], xaendarPackages: Set<string>): Set<string> {
  const packages = new Set<string>();
  const modules = new Set(entries);
  // A module added while the loop runs is visited by it too
  for (const module of modules) {
    const imported = imports.get(module);
    imported?.modules.forEach(path => modules.add(path));
    imported?.packages.forEach(name => addXaendarPackage(xaendarPackages, name) || packages.add(name));
  }

  return packages;
}

/**
 * Creates the transformer of the declarations rewriting the paths that lead to the modules of the library, and recording
 * the packages a `/// <reference types="…" />` names.
 *
 * @param rewrite - What the rewriting reads and collects.
 * @returns The transformer.
 */
function createSpecifierTransformer(rewrite: DeclarationsRewrite): TransformerFactory<SourceFile | Bundle> {
  return context => node => {
    if (!isSourceFile(node)) {
      return node;
    }

    const { packages } = getOrCreateImports(rewrite, toPosixPath(node.fileName));
    node.typeReferenceDirectives.forEach(({ fileName }) => packages.add(fileName === 'node' ? NODE_TYPES : toPackageName(fileName)));
    return rewriteSpecifiers(node, node.fileName, rewrite, context) as SourceFile;
  };
}

/**
 * Writes the declaration files of the library into the folder of the build, at their path relative to the folder of the
 * entry, rewritten as the emitted ones: the ones they import in turn join the set, and are written by the same loop.
 *
 * @param rewrite - What the rewriting reads and collected.
 * @param transformer - The transformer rewriting the paths.
 */
function writeDeclarationFiles({ program, base, declarationFiles }: DeclarationsRewrite, transformer: TransformerFactory<SourceFile | Bundle>): void {
  const outDir = toPosixPath(program.getCompilerOptions().outDir!);
  const printer = createPrinter();
  for (const fileName of declarationFiles) {
    const result = transform(program.getSourceFile(fileName)!, [transformer]);
    writeDeclaration(`${outDir}/${posix.relative(base, fileName)}`, printer.printFile(result.transformed[0] as SourceFile));
    result.dispose();
  }
}

/**
 * Writes a declaration file of the package, with the `.d.ts` extension the `package.json` and the manifest name it by.
 *
 * @param fileName - The path TypeScript gives it (`format.d.mts` for `format.mts`).
 * @param text - Its content.
 */
function writeDeclaration(fileName: string, text: string): void {
  const path = toPosixPath(fileName).replace(DECLARATION_FILE, '.d.ts');
  mkdirSync(posix.dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/**
 * Rewrites the paths of the imports, of the re-exports and of the `import()` types of a node of a declaration file, and
 * of the nodes it holds, leading to a module of the library (see {@link toLibrarySpecifier}).
 *
 * @param node - The node.
 * @param fileName - The path of the source file the declarations are emitted for.
 * @param rewrite - What the rewriting reads and collects.
 * @param context - The context of the transformation.
 * @returns The node, rewritten.
 */
function rewriteSpecifiers(node: Node, fileName: string, rewrite: DeclarationsRewrite, context: TransformationContext): Node {
  const { factory } = context;
  if (isImportDeclaration(node) && isStringLiteral(node.moduleSpecifier)) {
    const specifier = toLibrarySpecifier(node.moduleSpecifier.text, fileName, rewrite);
    return specifier ? factory.updateImportDeclaration(node, node.modifiers, node.importClause, factory.createStringLiteral(specifier), node.attributes) : node;
  }

  if (isExportDeclaration(node) && node.moduleSpecifier && isStringLiteral(node.moduleSpecifier)) {
    const specifier = toLibrarySpecifier(node.moduleSpecifier.text, fileName, rewrite);
    return specifier ? factory.updateExportDeclaration(node, node.modifiers, node.isTypeOnly, node.exportClause, factory.createStringLiteral(specifier), node.attributes) : node;
  }

  let rewritten = node;
  if (isImportTypeNode(node) && isLiteralTypeNode(node.argument) && isStringLiteral(node.argument.literal)) {
    const specifier = toLibrarySpecifier(node.argument.literal.text, fileName, rewrite);
    if (specifier) {
      rewritten = factory.updateImportTypeNode(node, factory.createLiteralTypeNode(factory.createStringLiteral(specifier)), node.attributes, node.qualifier, node.typeArguments, node.isTypeOf);
    }
  }

  return visitEachChild(rewritten, child => rewriteSpecifiers(child, fileName, rewrite, context), context);
}

/**
 * Writes the path a declaration file of a library imports one of its modules by: relative to the declaration, with the
 * extension of the JavaScript of the build (`./legacy.js` for the declaration file `legacy.d.ts`, which joins the ones
 * to write).
 *
 * @param specifier - The path, as written in the source.
 * @param fileName - The path of the source file the declarations are emitted for.
 * @param rewrite - What the rewriting reads and collects.
 * @returns The path, `undefined` when it leads outside of the library (a package, recorded)
 *   or is written so already.
 */
function toLibrarySpecifier(specifier: string, fileName: string, rewrite: DeclarationsRewrite): string | undefined {
  const { program, base, declarationFiles } = rewrite;
  const { resolvedModule } = resolveModuleName(specifier, fileName, program.getCompilerOptions(), sys);
  const target = resolvedModule && toPosixPath(resolvedModule.resolvedFileName);
  const imports = getOrCreateImports(rewrite, toPosixPath(fileName));
  if (!target?.startsWith(`${base}/`)) {
    const name = toTypePackage(specifier, target !== undefined, program);
    name && imports.packages.add(name);
    return undefined;
  }

  imports.modules.add(target);
  if (DECLARATION_FILE.test(target)) {
    declarationFiles.add(target);
  }

  const path = posix.relative(posix.dirname(toPosixPath(fileName)), target).replace(/(?:\.d)?\.[cm]?tsx?$/, '.js');
  // A name can start with a dot (`.shared/badge`): only `../` makes the path relative already
  const relative = path.startsWith('../') ? path : `./${path}`;
  return relative === specifier ? undefined : relative;
}

/**
 * Reads what the declarations of a module import, recorded so far.
 *
 * @param rewrite - What the rewriting reads and collects.
 * @param fileName - The absolute path of the source of the module.
 * @returns What they import, to fill.
 */
function getOrCreateImports({ imports }: DeclarationsRewrite, fileName: string): DeclarationImports {
  let imported = imports.get(fileName);
  if (!imported) {
    imported = { modules: new Set(), packages: new Set() };
    imports.set(fileName, imported);
  }

  return imported;
}

/**
 * Tells the package a path of a declaration needs installed.
 *
 * @param specifier - The path, which leads outside of the library.
 * @param resolved - Whether TypeScript finds a file at it.
 * @param program - The program of the library.
 * @returns The name of the package, `undefined` for a path that is not one of a package, or for a module a declaration
 *   file describes (`declare module 'legacy'`), of whose package nothing tells.
 */
function toTypePackage(specifier: string, resolved: boolean, program: Program): string | undefined {
  if (LOCAL_SPECIFIER.test(specifier)) {
    return undefined;
  }

  // As TypeScript does, before a package of the same name: npm installs an `events` or a `buffer` for the bundlers
  const isDescribed = program.getTypeChecker().getAmbientModules().some(({ name }) => name === `"${specifier}"`);
  if (isBuiltin(specifier) && (isDescribed || !resolved)) {
    return NODE_TYPES;
  }

  return isDescribed && !resolved ? undefined : toPackageName(specifier);
}

/**
 * Reads the name of the package a path leads into.
 *
 * @param specifier - The path (`@acme/icons/star`).
 * @returns The name (`@acme/icons`).
 */
function toPackageName(specifier: string): string {
  return specifier.split('/', specifier.startsWith('@') ? 2 : 1).join('/');
}
