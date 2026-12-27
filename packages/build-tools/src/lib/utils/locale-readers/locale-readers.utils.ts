import { getOrInsertComputed } from '@xaendar/common';
import { resolveModule } from '@xaendar/language-core';
import { dirname } from 'node:path';
import { type CompilerOptions, createSourceFile, forEachChild, type ImportDeclaration, isImportDeclaration, isNamedImports, type Node, ScriptTarget } from 'typescript';
import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import { getReadSpecifier } from '../code-imports/code-imports.utils';

/**
 * What `@xaendar/i18n` exports that reads no locale: what changes it.
 */
const WRITERS: ReadonlySet<string> = new Set(['setLocale', 'startI18n']);

/**
 * Matches a declaration file, whose code cannot be read.
 */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

/**
 * Tells what of the locale a module reads.
 *
 * @param file - The path of the module.
 * @returns What it reads, for the report of the build, `undefined` when it reads nothing of it.
 */
export type LocaleReader = (file: string) => string | undefined;

/**
 * Makes the function telling what of the locale of the application a module of the project reads: what it imports of
 * `@xaendar/i18n` (`msg`, a formatter, `locale`, `pluralCategory`), itself or through the modules of the project it imports.
 * In a build holding every locale what such a module computes changes with the language, which only the browser follows.
 *
 * What a module imports counts, whatever it does of it: a component reading a text in a getter, or calling a function of
 * another module, cannot be told from one that never does.
 *
 * @param readFile - Reads a file.
 * @param compilerOptions - Project compiler options, driving how the modules are resolved.
 * @returns The function, which reads each module once.
 */
export function createLocaleReader(readFile: (path: string) => string | undefined, compilerOptions: CompilerOptions): LocaleReader {
  const modules = new Map<string, { readonly reads: string | undefined, readonly imports: readonly string[] }>();
  const readModule = (file: string): { readonly reads: string | undefined, readonly imports: readonly string[] } => {
    let reads: string | undefined;
    const imports = new Array<string>();
    const visit = (node: Node): void => {
      const specifier = getReadSpecifier(node);
      if (specifier === I18N_EXTENSION_NAME) {
        const names = isImportDeclaration(node) ? getImportedNames(node) : ['its exports'];
        reads ??= describeLocaleRead(names);
      } else if (specifier) {
        const resolved = resolveModule(dirname(file), specifier, compilerOptions);
        if (resolved && !resolved.external && !DECLARATION_FILE.test(resolved.fileName)) {
          imports.push(resolved.fileName);
        }
      }

      forEachChild(node, visit);
    };

    visit(createSourceFile(file, readFile(file) ?? '', ScriptTarget.Latest, true));
    return { reads, imports };
  };

  return file => {
    const visited = new Set([file]);
    // The modules found while it is walked are walked too
    for (const current of visited) {
      const { reads, imports } = getOrInsertComputed(modules, current, readModule);
      if (reads) {
        return reads;
      }

      for (let i = 0; i < imports.length; i++) {
        visited.add(imports[i]);
      }
    }

    return undefined;
  };
}

/**
 * Describes what names of `@xaendar/i18n` read of the locale.
 *
 * @param names - The names imported.
 * @returns The first one reading it, for the report of the build, `undefined` when none does.
 */
export function describeLocaleRead(names: readonly string[]): string | undefined {
  const name = names.find(candidate => !WRITERS.has(candidate));
  return name === undefined ? undefined : `reads the locale of the application, through ${name} of ${I18N_EXTENSION_NAME}`;
}

/**
 * Lists the values an import declaration reads of a module.
 *
 * @param declaration - The declaration, reading a value at least.
 * @returns The names exported by the module, or what stands for them all.
 */
function getImportedNames({ importClause }: ImportDeclaration): string[] {
  const bindings = importClause!.namedBindings;
  if (!bindings || !isNamedImports(bindings)) {
    return ['its exports'];
  }

  return bindings.elements.filter(({ isTypeOnly }) => !isTypeOnly).map(({ name, propertyName = name }) => propertyName.text);
}
