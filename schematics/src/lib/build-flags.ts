import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';

/**
 * The file a published package reads a flag from where nothing defines it, by the conditions of the bundler (see
 * {@link FLAGS}).
 */
type FlagConditions = {
  /**
   * The specifier the package imports the flag through, a key of the `imports` of its `package.json`.
   */
  readonly specifier: string,
  /**
   * The condition under which the flag is `false`, for good.
   */
  readonly off: string,
  /**
   * The conditions, looked at before {@link off}, that keep the flag as its source tells it.
   */
  readonly on: readonly string[]
};

/**
 * The flags of the packages, by the identifier `@xaendar/build-tools` defines, each with the conditions turning it off
 * in an application bundled without its plugin, `undefined` when no condition tells it.
 *
 * N.B. Deliberate: the `imports` of the package, never its `exports`: only the file holding the flag changes with the
 * condition, so a process where the bundler and Node resolve a package differently (Vitest, the server rendering of Vite)
 * still holds one copy of its code and of its state.
 *
 * N.B. Deliberate: the condition the plugin of `@xaendar/build-tools` sets in every environment comes first: what it
 * defines decides alone, as in a dev server started with `NODE_ENV=production`, or in the browser mode of Vitest, where
 * it defines no flag of the server since the specs render on the server there too.
 *
 * N.B. Deliberate: the conditions of the workers come before `browser`, which their bundlers (Wrangler) set too.
 */
const FLAGS: Readonly<Record<string, FlagConditions | undefined>> = {
  __XAENDAR_DEV__: { specifier: '#dev-mode', off: 'production', on: ['xaendar-flags'] },
  __XAENDAR_SERVER__: { specifier: '#server', off: 'browser', on: ['xaendar-flags', 'workerd', 'worker'] },
  __XAENDAR_HYDRATION__: undefined
};

/**
 * A constant of a package telling a flag, such as `DEV_MODE`.
 */
type Flag = {
  /**
   * The name of the constant.
   */
  readonly name: string,
  /**
   * Gives what the conditions reading the constant hold in its place, from the name the module imports it by.
   */
  readonly expression: (local: string) => string,
  /**
   * The file the constant is imported from, `undefined` when the expression alone tells it.
   */
  readonly conditions: FlagConditions | undefined
};

/**
 * A change to the text of a module.
 */
type Edit = {
  /**
   * Where the text replaced starts.
   */
  readonly start: number,
  /**
   * Where the text replaced ends.
   */
  readonly end: number,
  /**
   * The text written in its place.
   */
  readonly text: string
};

/**
 * What a package publishes of its flags.
 */
export type FlagFiles = {
  /**
   * The content of the files, by their path in the folder of the build.
   */
  readonly files: Record<string, string>,
  /**
   * The `imports` of the `package.json`, `undefined` for a package reading no file of a flag.
   */
  readonly imports: Record<string, Record<string, string>> | undefined
};

/**
 * Creates the plugin writing the flags of a package in the conditions that read them, so that every bundler defining
 * them leaves out the code they guard: the sources read a constant (`if (HYDRATION)`), which a bundler folding the
 * constants of a module only where they are declared, as esbuild, keeps with all it guards. Where nothing defines them, the
 * flags of the development and of the server are read from a file of their own, chosen by the conditions of the bundler.
 *
 * @param files - Filled with what the modules read, by the specifier of each flag: the module of its source.
 * @returns The plugin.
 */
export function createBuildFlagsPlugin(files: Map<string, string>): Plugin {
  const specifiers = new Set(Object.values(FLAGS).map(flag => flag?.specifier));
  return {
    name: 'xaendar-build-flags',
    enforce: 'pre',
    buildStart() {
      files.clear();
    },
    resolveId(source) {
      return specifiers.has(source) ? { id: source, external: true } : undefined;
    },
    transform(code, id) {
      const path = id.replace(/\?.*$/, '');
      return path.endsWith('.ts') ? inlineFlags(path, code, files) : undefined;
    }
  };
}

/**
 * Gives the files of the flags a package read (see {@link createBuildFlagsPlugin}) and the `imports` leading to them.
 *
 * @param sources - The module of the source of each flag, by its specifier.
 * @param outDir - The folder of the build, from the one of the package (`dist`).
 * @returns The files and the `imports`.
 */
export function createFlagFiles(sources: ReadonlyMap<string, string>, outDir: string): FlagFiles {
  const files: Record<string, string> = {};
  const imports: Record<string, Record<string, string>> = {};
  for (const [specifier, path] of Array.from(sources).sort(([a], [b]) => a < b ? -1 : 1)) {
    const flag = readFlags(path).find(({ conditions }) => conditions?.specifier === specifier)!;
    const { off, on } = flag.conditions!;
    const file = `flags/${specifier.slice(1)}`;
    const target = `./${outDir}/${file}.js`;
    files[`${file}.js`] = ts.transpileModule(readFileSync(path, 'utf-8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText;
    files[`${file}.${off}.js`] = `/** Read in place of \`${specifier.slice(1)}.js\` by the bundlers setting the condition \`${off}\`. */\nexport const ${flag.name} = false;\n`;
    imports[specifier] = { ...Object.fromEntries(on.map(condition => [condition, target])), [off]: `./${outDir}/${file}.${off}.js`, default: target };
  }

  return { files, imports: sources.size ? imports : undefined };
}

/**
 * Writes the flags a module imports in place of the constants.
 *
 * @param path - The path of the module.
 * @param code - Its source.
 * @param files - Filled with the flags read from a file of their own.
 * @returns The source, `undefined` when the module imports no flag.
 * @throws If the module declares a name of a flag it imports again, or reads one where no expression can be written.
 */
function inlineFlags(path: string, code: string, files: Map<string, string>): string | undefined {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const edits: Edit[] = [];
  const expressions = new Map<string, string>();
  for (const statement of source.statements) {
    const clause = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : ts.isExportDeclaration(statement) ? statement.exportClause : undefined;
    if (!clause || !(ts.isNamedImports(clause) || ts.isNamedExports(clause))) {
      continue;
    }

    const specifier = ((statement as ts.ImportDeclaration | ts.ExportDeclaration).moduleSpecifier as ts.StringLiteral | undefined)?.text;
    const module = specifier?.startsWith('.') ? resolve(dirname(path), `${specifier}.ts`) : undefined;
    const flags = module && existsSync(module) ? readFlags(module) : [];
    if (!flags.length) {
      continue;
    }

    const kept: string[] = [];
    const added: string[] = [];
    for (const element of clause.elements) {
      const flag = flags.find(({ name }) => name === (element.propertyName ?? element.name).text);
      const isImport = ts.isImportSpecifier(element);
      if (flag && isImport) {
        expressions.set(element.name.text, flag.expression(element.name.text));
      }

      if (flag?.conditions) {
        files.set(flag.conditions.specifier, module!);
        added.push(`${isImport ? 'import' : 'export'} { ${element.getText(source)} } from '${flag.conditions.specifier}';`);
      } else if (!flag || !isImport) {
        kept.push(element.getText(source));
      }
    }

    const rest = kept.length ? [`${ts.isImportDeclaration(statement) ? 'import' : 'export'} { ${kept.join(', ')} } from '${specifier}';`] : [];
    edits.push({ start: statement.getStart(source), end: statement.getEnd(), text: rest.concat(added).join(' ') });
  }

  if (!edits.length) {
    return undefined;
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      return;
    }

    const expression = ts.isIdentifier(node) ? expressions.get(node.text) : undefined;
    if (expression && !isPropertyName(node as ts.Identifier)) {
      const { parent } = node;
      if (ts.isShorthandPropertyAssignment(parent) || 'name' in parent && parent.name === node) {
        throw new Error(`${path}: the flag ${node.getText(source)} is declared again, or given as a shorthand property`);
      }

      edits.push({ start: node.getStart(source), end: node.getEnd(), text: expression });
    }

    ts.forEachChild(node, visit);
  };
  visit(source);

  let result = code;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, start) + text + result.slice(end);
  }

  return result;
}

/**
 * Tells whether an identifier names a member rather than reading a variable (`options.SERVER`, `{ SERVER: 1 }`, the
 * member of a class or of a type).
 *
 * @param node - The identifier.
 * @returns `true` for the name of a member.
 */
function isPropertyName(node: ts.Identifier): boolean {
  const { parent } = node;
  const isMember = ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent) || ts.isClassElement(parent) || ts.isTypeElement(parent);
  return isMember && parent.name === node;
}

/**
 * Reads the flags a module exports: its constants telling an identifier of {@link FLAGS}.
 *
 * @param path - The path of the module.
 * @returns The flags, none for any other module.
 */
function readFlags(path: string): Flag[] {
  const code = readFileSync(path, 'utf-8');
  if (!/^export const \w+ = .*__XAENDAR_/m.test(code)) {
    return [];
  }

  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true);
  const flags: Flag[] = [];
  for (const statement of source.statements) {
    const declaration = ts.isVariableStatement(statement) ? statement.declarationList.declarations[0] : undefined;
    const initializer = declaration?.initializer?.getText(source) ?? '';
    const identifier = Object.keys(FLAGS).find(name => initializer.includes(name));
    if (!declaration || !identifier) {
      continue;
    }

    const name = declaration.name.getText(source);
    if (initializer === `typeof ${identifier} === 'boolean' && ${identifier}`) {
      // Off where nothing defines it: no condition has anything to turn off
      flags.push({ name, expression: () => `(${initializer})`, conditions: undefined });
      continue;
    }

    const conditions = FLAGS[identifier];
    const defined = `(typeof ${identifier} !== 'boolean' || ${identifier})`;
    flags.push({ name, expression: local => conditions ? `(${local} && ${defined})` : defined, conditions });
  }

  return flags;
}
