import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { PackageJson } from 'type-fest';
import ts from 'typescript';
import { PluginOption, UserConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { createBuildFlagsPlugin, createFlagFiles } from './schematics/src/lib/build-flags.js';

/**
 * Options used to extend the shared Vite config.
 */
export type ViteConfigOptions = {
  plugins?: PluginOption[],
  secondaryEntryPoints?: Record<string, string>,
  /**
   * Modules built beside the entry points and left out of the `exports`, without declarations: files the package finds by
   * their path, such as the worker the plugin of `@xaendar/pwa` bundles, which nobody can import.
   */
  internalEntryPoints?: Record<string, string>,
  /**
   * Removes the `declare global` blocks from the declaration files: for a package whose sources declare the globals of another
   * package only to be type-checked, while its users get them from that package.
   */
  removeGlobalDeclarations?: boolean,
  /**
   * Declaration files of another package (paths relative to the package directory) declaring globals its sources use, such as
   * the `Window` of the event contract of `@xaendar/core`: they are added to the files the declarations are generated from, only
   * so that the sources type-check, and the `declare global` blocks they bring are removed from the declaration files.
   */
  typeCheckFiles?: string[],
  /**
   * Whether the declarations tagged `@internal` are left out of the declaration files: the members of a class its own
   * package extends in other modules, `protected` rather than `private`, which are no part of its API.
   */
  stripInternal?: boolean,
  /**
   * Whether the sources the package imports from a Node package of the repository (the compiler, reached through its
   * `extension` entry) are type-checked with the types of Node, which they use: the package itself stays a browser one.
   */
  nodeTypes?: boolean,
  /**
   * The modules left out of the bundle besides the packages of the repository and the ones of Node (`node:fs`): the peers of an
   * entry for Node.
   */
  external?: (string | RegExp)[],
  /**
   * The packages of the repository whose code the package holds instead of importing it, development dependencies then: for
   * functions it alone uses, which an application would load in a file of their own when its first module and a later one
   * both reach the package they come from.
   */
  bundled?: string[],
  /**
   * Whether each module of the sources stays a file beside the entry, which imports them: a bundler divides the code of an
   * application by file, so a package of one file is loaded whole by the first page as soon as it uses a function of it,
   * with what only the pages loaded later need.
   */
  preserveModules?: boolean,
  /**
   * The declaration files of the package (paths relative to its directory) that no import reaches: scripts declaring the
   * modules an application imports without declarations of theirs, such as the ones a plugin writes, or an interface two
   * packages merge. They are published as they are, next to the declarations of the main entry, which reference them.
   */
  ambientDeclarations?: readonly string[],
}

/**
 * Builds the standard Vite configuration for Xaendar packages.
 *
 * @param name Package name (for example, `@xaendar/core`).
 * @param dirName Absolute path of the package directory.
 * @param options Optional build extensions (plugins and secondary entry points).
 * @returns A reusable Vite user configuration.
 */
export default function getViteConfig(name: string, dirName: string, options?: ViteConfigOptions): UserConfig {
  const fileName = JSON.parse(JSON.stringify(name.split('/').join('-').slice(1)));
  const outDir = resolve(dirName, `../../dist/${name}`);
  const distDir = join(outDir, 'dist');
  const secondaryEntryPoints = options?.secondaryEntryPoints ?? {};
  const internalEntryPoints = options?.internalEntryPoints ?? {};
  const entry: Record<string, string> = { [fileName]: resolve(dirName, 'src/public-api.ts') };
  for (const [entryPoint, path] of Object.entries({ ...secondaryEntryPoints, ...internalEntryPoints })) {
    entry[entryPoint] = resolve(dirName, path);
  }

  const typeCheckFiles = (options?.typeCheckFiles ?? []).map(path => resolve(dirName, path).replace(/\\/g, '/'));
  // The `Signal` global of @xaendar/signals is included to type-check every package (ssr reaches the sources of core),
  // but published only by signals: two packages declaring it would make TypeScript report duplicate identifiers
  const removedGlobalFiles = fileName === 'xaendar-signals' ? typeCheckFiles : [...typeCheckFiles, resolve(dirName, '../signals/src/globals.d.ts').replace(/\\/g, '/')];
  const flagSources = new Map<string, string>();
  const plugins: PluginOption[] = [
    createBuildFlagsPlugin(flagSources),
    createCheckNodeModulesPlugin(fileName),
    createGeneratePackageJsonPlugin(dirName, fileName, outDir, secondaryEntryPoints, flagSources),
    dts({
      exclude: ['spec', 'testing'].map(kind => `**/packages/${fileName.split('-')[1]}/**/*.${kind}.ts`),
      include: [
        `**/packages/${fileName.split('-')[1]}/**/*.ts`,
        '**/packages/signals/**/globals.d.ts',
        ...typeCheckFiles
      ],
      bundleTypes: true,
      compilerOptions: options?.stripInternal || options?.nodeTypes ? { ...(options.stripInternal && { stripInternal: true }), ...(options.nodeTypes && { types: ['node'] }) } : undefined,
      outDirs: distDir,
      root: resolve(dirName, 'src'),
      afterDiagnostic(diagnostics) {
        // The plugin only logs the errors of the sources: the build must fail, or the declarations are published with them
        const errors = diagnostics.filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
        if (errors.length) {
          throw new Error(`${name}: ${errors.length} type error(s) found while generating the declaration files`);
        }
      },
      afterBuild() {
        for (const entryPoint of Object.keys(internalEntryPoints)) {
          rmSync(join(distDir, `${entryPoint}.d.ts`), { force: true });
        }

        const entryPoints = readEntryPoints(resolve(dirName, '../../tsconfig.json'));
        const sourceImportRegex = /from (['"])(?:\.\.\/)*([^'"]+\/src\/[^'"]+)\1/g;
        const dts = readdirSync(distDir, { recursive: true, encoding: 'utf-8' }).filter(entry => entry.endsWith('.d.ts')).map((entry) => join(distDir, entry));
        for (const filePath of dts) {
          const content = readFileSync(filePath, 'utf-8');
          // An import of another package's sources becomes one of its entry point: `@xaendar/core`, `@xaendar/core/testing`
          const result = content.replace(sourceImportRegex, (match, quote, path) => {
            const specifier = entryPoints.get(path);
            return specifier ? `from ${quote}${specifier}${quote}` : match;
          });

          console.log(result === content, filePath);
          if (result !== content) {
            writeFileSync(filePath, result);
          }
        }

        const mainPath = join(distDir, `${fileName}.d.ts`);
        const secondaryFiles = Object.keys(secondaryEntryPoints).map(entryPoint => ({ path: join(distDir, `${entryPoint}.d.ts`), specifier: `${name}/${entryPoint}` }));
        for (const { path, specifier } of secondaryFiles) {
          importFromEntryPoint(mainPath, path, specifier);
        }

        // Then each secondary entry point imports what it copies of the main one and of the others: a component typed
        // with the CustomElement of @xaendar/core must match the one createFixture of @xaendar/core/testing expects
        for (const { path } of secondaryFiles) {
          importFromEntryPoint(path, mainPath, name);
          for (const other of secondaryFiles) {
            if (other.path !== path) {
              importFromEntryPoint(path, other.path, other.specifier);
            }
          }
        }

        if (options?.removeGlobalDeclarations) {
          for (const filePath of dts) {
            removeGlobalDeclarations(filePath);
          }
        } else if (removedGlobalFiles.length) {
          const blocks = new Set<string>();
          for (let i = 0; i < removedGlobalFiles.length; i++) {
            const path = removedGlobalFiles[i];
            const source = ts.createSourceFile(path, readFileSync(path, 'utf-8'), ts.ScriptTarget.Latest, true);
            const globalBlocks = getGlobalBlocks(source);
            for (let j = 0; j < globalBlocks.length; j++) {
              blocks.add(normalizeLineEndings(globalBlocks[j].getText(source)));
            }
          }

          for (const filePath of dts) {
            removeGlobalDeclarations(filePath, blocks);
          }
        }

        for (const filePath of dts) {
          restoreExportedNames(filePath);
        }

        if (options?.ambientDeclarations) {
          for (const path of options.ambientDeclarations) {
            copyFileSync(resolve(dirName, path), join(distDir, basename(path)));
          }

          const references = options.ambientDeclarations.map(path => `/// <reference path="./${basename(path)}" />\n`).join('');
          writeFileSync(mainPath, `${references}${readFileSync(mainPath, 'utf-8').replace(/^\/\/\/ <reference path=.*\r?\n/gm, '')}`);
        }
      }
    })
  ];
  if (options?.plugins?.length) {
    plugins.push(...options.plugins);
  }

  return {
    build: {
      target: 'esnext',
      lib: {
        entry,
        name,
        fileName: (_, entryName) => `${entryName}.js`,
        formats: ['es']
      },
      outDir: distDir,
      emptyOutDir: true,
      rollupOptions: {
        // The declarations hold the comments of the API: the code keeps only the annotations of the bundlers and the licenses
        output: {
          comments: { jsdoc: false },
          ...(options?.preserveModules && { preserveModules: true, preserveModulesRoot: resolve(dirName, 'src') })
        },
        external: [
          '@xaendar/common',
          '@xaendar/compiler',
          '@xaendar/compiler/extension',
          '@xaendar/compiler/extension/define',
          '@xaendar/core',
          '@xaendar/core/apply-decorators',
          '@xaendar/core/devtools',
          '@xaendar/core/testing',
          '@xaendar/di',
          '@xaendar/di/devtools',
          '@xaendar/internals',
          '@xaendar/internals/dom',
          '@xaendar/reactivity',
          '@xaendar/signals',
          '@xaendar/types',
          'magic-string',
          'typescript',
          /^node:/,
          ...(options?.external ?? [])
        ].filter(module => typeof module !== 'string' || !options?.bundled?.includes(module))
      },
      minify: false,
      sourcemap: false
    },
    // The packages bundled are read from their sources, through the aliases of the root `tsconfig.json`
    resolve: options?.bundled ? { tsconfigPaths: true } : undefined,
    logLevel: 'info',
    plugins
  };
}

/**
 * Creates the plugin that stops the build of a package whose published code could not use a module of Node it imports: Vite
 * builds for the browser, where it replaces a module of Node imported without `node:` by an empty one, silently, and a main entry
 * importing one would break the applications bundling it.
 *
 * @param fileName Output file name of the main entry.
 * @returns A Vite plugin that checks the chunks written.
 */
function createCheckNodeModulesPlugin(fileName: string): PluginOption {
  return {
    name: 'check-node-modules',
    generateBundle(_, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk' && output.moduleIds.some(id => id.includes('vite-browser-external'))) {
          this.error(`${output.fileName} holds an empty module in place of one of Node: import it with "node:"`);
        }
      }

      // The files imported are added as they are found, so the loop goes through all the ones the main entry reaches
      const reached = new Set([`${fileName}.js`]);
      for (const file of reached) {
        const output = bundle[file];
        if (output?.type === 'chunk') {
          for (const path of output.imports) {
            if (path.startsWith('node:')) {
              this.error(`The main entry imports ${path} (${file}), which a browser does not have: move it to a secondary entry`);
            }

            reached.add(path);
          }
        }
      }
    }
  };
}

/**
 * Creates the plugin that writes the distribution `package.json`.
 *
 * @param dirName Absolute path of the current package directory.
 * @param fileName Output file name derived from the package name.
 * @param outDir Output root directory for the package.
 * @param secondaryEntryPoints Additional export entry points.
 * @param flagSources The modules of the flags the package reads from a file of their own (see `createBuildFlagsPlugin`).
 * @returns A Vite plugin that generates `package.json` in the output folder.
 */
function createGeneratePackageJsonPlugin(dirName: string, fileName: string, outDir: string, secondaryEntryPoints: Record<string, string>, flagSources: ReadonlyMap<string, string>): PluginOption {
  return {
    name: 'generate-package-json',
    writeBundle() {
      const pkgPath = resolve(dirName, 'package.json');
      const pkg: PackageJson = JSON.parse(readFileSync(pkgPath, 'utf-8'));

      // No `import` condition, which `require()` does not match: Node loads an ES module with it too, so a CommonJS project,
      // as the one of `npm init`, and Jest find the packages
      const exports: PackageJson.ExportConditions = {
        '.': {
          types: `./dist/${fileName}.d.ts`,
          default: `./dist/${fileName}.js`
        },
        './package.json': './package.json'
      };
      for (const entryPoint of Object.keys(secondaryEntryPoints)) {
        exports[`./${entryPoint}`] = {
          types: `./dist/${entryPoint}.d.ts`,
          default: `./dist/${entryPoint}.js`
        };
      }

      const distPkg: Record<string, unknown> = {
        name: pkg.name,
        version: pkg.version,
        description: pkg.description,
        sideEffects: false,
        type: 'module',
        main: `./dist/${fileName}.js`,
        module: `./dist/${fileName}.js`,
        types: `./dist/${fileName}.d.ts`,
        exports
      };

      const { files, imports } = createFlagFiles(flagSources, 'dist');
      if (imports) {
        distPkg.imports = imports;
        for (const [path, content] of Object.entries(files)) {
          mkdirSync(dirname(join(outDir, 'dist', path)), { recursive: true });
          writeFileSync(join(outDir, 'dist', path), content);
        }
      }

      const { peerDependencies, dependencies, repository } = pkg;
      // npm checks the repository against the one of the workflow publishing with provenance
      if (repository) {
        distPkg.repository = repository;
      }

      if (peerDependencies && Object.keys(peerDependencies).length) {
        distPkg.peerDependencies = peerDependencies;
        // A peer a package needs only for one of its entries (the compiler of `@xaendar/i18n/compiler`) is optional
        if (pkg.peerDependenciesMeta) {
          distPkg.peerDependenciesMeta = pkg.peerDependenciesMeta;
        }
      }

      // What the package provides the compiler, which finds it from there (see `findCompilerExtensionEntries`): the module of
      // its extension, a path of the published package (`./dist/compiler.js`), and the signals it exports
      const { compilerExtension, signals } = (pkg as { xaendar?: { compilerExtension?: string, signals?: object } }).xaendar ?? {};
      if (compilerExtension || signals) {
        distPkg.xaendar = { compilerExtension, signals };
      }

      if (dependencies && Object.keys(dependencies).length) {
        distPkg.dependencies = dependencies;
      }

      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, 'package.json'), JSON.stringify(distPkg, null, 2));
    }
  };
}

/**
 * A top-level declaration of a declaration file, as compared between two of them.
 */
type Declaration = {
  /**
   * The name of the declaration.
   */
  name: string,
  /**
   * Whether the declaration is exported.
   */
  exported: boolean,
  /**
   * The text of the declaration, without its JSDoc and without its `export` modifier.
   */
  text: string,
  /**
   * The statement declaring it.
   */
  statement: ts.Statement
};

/**
 * Reads the entry points of the packages from the aliases of the root `tsconfig.json`: the specifier of each one by the
 * path of its source under `packages/`, without extension (`core/src/testing/index` gives `@xaendar/core/testing`), as
 * the declarations of another package import it once bundled.
 *
 * @param tsconfigPath Path of the root `tsconfig.json`.
 * @returns The specifiers by path.
 */
function readEntryPoints(tsconfigPath: string): Map<string, string> {
  const paths: Record<string, readonly string[]> = JSON.parse(readFileSync(tsconfigPath, 'utf-8')).compilerOptions.paths;
  const entryPoints = new Map<string, string>();
  for (const [specifier, [path]] of Object.entries(paths)) {
    entryPoints.set(path.replace(/^\.\/packages\//, ''), specifier);
  }

  return entryPoints;
}

/**
 * Replaces, in the declaration file of an entry point, the copies of the declarations exported by the declaration file of
 * another entry point with an import from that entry point.
 *
 * The declaration files are bundled one per entry point, and each one inlines its own copy of the declarations it uses: a copy
 * of a nominal type, such as one keyed by a `unique symbol`, is a type of its own, so a value typed through one entry point
 * would not match the same type used by another (`createFixture(MyComponent)` of `@xaendar/core/testing` rejected a component
 * extending the `CustomElement` of `@xaendar/core`). Only the declarations the file does not export and whose text is identical
 * to the one exported by the other file are replaced; the ones they alone used are removed.
 *
 * @param mainPath Path of the declaration file importing.
 * @param secondaryPath Path of the declaration file of the entry point imported.
 * @param specifier The module specifier of the entry point imported (for example, `@xaendar/core/testing`).
 */
function importFromEntryPoint(mainPath: string, secondaryPath: string, specifier: string): void {
  const content = readFileSync(mainPath, 'utf-8');
  const main = readDeclarations(mainPath, content);
  // The texts of the declarations exported, by name: a name can declare several, merged (a class and an interface)
  const secondary = new Map<string, Set<string>>();
  const secondaryDeclarations = readDeclarations(secondaryPath, readFileSync(secondaryPath, 'utf-8'));
  for (let i = 0; i < secondaryDeclarations.length; i++) {
    const declaration = secondaryDeclarations[i];
    if (declaration.exported) {
      let texts = secondary.get(declaration.name);
      if (!texts) {
        secondary.set(declaration.name, texts = new Set());
      }

      texts.add(normalizeNames(declaration.text));
    }
  }

  // A name is imported only when each of its declarations is a copy, or one left would clash with the import
  const kept = new Set<string>();
  for (let i = 0; i < main.length; i++) {
    const { name, exported, text } = main[i];
    if (exported || !secondary.get(name)?.has(normalizeNames(text))) {
      kept.add(name);
    }
  }

  const copies = main.filter(declaration => !kept.has(declaration.name));
  if (!copies.length) {
    return;
  }

  // Removed from the last one, so that the positions of the previous ones stay valid
  let result = content;
  for (let i = copies.length - 1; i >= 0; i--) {
    const { statement } = copies[i];
    result = result.slice(0, statement.getFullStart()) + result.slice(statement.getEnd());
  }

  const names = Array.from(new Set(copies.map(declaration => declaration.name))).join(', ');
  writeFileSync(mainPath, removeUnreferencedDeclarations(mainPath, `import { ${names} } from '${specifier}';\n${result}`));
}

/**
 * Gives back their name to the declarations the bundler renamed because a global one has it too (`Function_2`, exported as
 * `Function`): the editor and the errors of TypeScript show the name a type is declared with, not the one it is exported with.
 * What names the global one in the same file names it through `globalThis`: `globalThis.Signal.State` for the `Signal` of
 * `reactivity`, which would hide it.
 *
 * @param filePath Path of the declaration file.
 */
function restoreExportedNames(filePath: string): void {
  const content = readFileSync(filePath, 'utf-8');
  const source = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
  const statements = Map.groupBy(source.statements, statement => nameOf(statement));
  const names = new Map<string, string>();
  const globals = new Set<string>();
  const edits = new Array<{ start: number; end: number; text: string }>();
  for (const statement of source.statements) {
    const renamed = readRenamedExport(statement);
    const declarations = renamed && statements.get(renamed.name);
    // Where an import or a type parameter has the name too, a reference may not be to the global one
    if (!declarations || statements.has(renamed.exportedName) || isLocalName(source, renamed.exportedName)) {
      continue;
    }

    names.set(renamed.name, renamed.exportedName);
    globals.add(renamed.exportedName);
    edits.push({ start: statement.getFullStart(), end: statement.getEnd(), text: '' });
    for (const declaration of declarations) {
      edits.push({ start: declaration.getStart(source), end: declaration.getStart(source), text: 'export ' });
    }
  }

  if (!names.size) {
    return;
  }

  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && !ts.isExportSpecifier(node.parent)) {
      const name = names.get(node.text) ?? (globals.has(node.text) && isReference(node) ? `globalThis.${node.text}` : undefined);
      if (name) {
        edits.push({ start: node.getStart(source), end: node.getEnd(), text: name });
      }
    }

    ts.forEachChild(node, visit);
  };
  visit(source);

  // Written from the last one, so that the positions of the previous ones stay valid
  edits.sort((first, second) => second.start - first.start);
  let result = content;
  for (const { start, end, text } of edits) {
    result = result.slice(0, start) + text + result.slice(end);
  }

  writeFileSync(filePath, result);
}

/**
 * Whether an import or a type parameter of a declaration file has a name.
 *
 * @param node The declaration file, or one of its nodes.
 * @param name The name.
 * @returns `true` if one has it.
 */
function isLocalName(node: ts.Node, name: string): boolean {
  return (ts.isImportSpecifier(node) || ts.isTypeParameterDeclaration(node)) && node.name.text === name
    || !!ts.forEachChild(node, child => isLocalName(child, name));
}

/**
 * Whether an identifier refers to a type, a value or a namespace, and is not the name of a member or of a parameter.
 *
 * @param identifier The identifier, in a declaration file.
 * @returns `true` for the `Signal` of `Signal`, `Signal.State`, `typeof Signal` and `extends Signal`.
 */
function isReference(identifier: ts.Identifier): boolean {
  const { parent } = identifier;
  return ts.isTypeReferenceNode(parent) || ts.isTypeQueryNode(parent) || ts.isExpressionWithTypeArguments(parent)
    || ts.isQualifiedName(parent) && parent.left === identifier;
}

/**
 * Reads the export of a declaration the bundler renamed: `export { Function_2 as Function }`.
 *
 * @param statement A top-level statement of a declaration file.
 * @returns The name of the declaration and the one it is exported with, or `undefined` for any other statement.
 */
function readRenamedExport(statement: ts.Statement): { name: string; exportedName: string } | undefined {
  if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier || !statement.exportClause || !ts.isNamedExports(statement.exportClause) || statement.exportClause.elements.length !== 1) {
    return undefined;
  }

  const [{ name: { text: exportedName }, propertyName }] = statement.exportClause.elements;
  const name = propertyName?.text;
  return name && /^_\d+$/.test(name.slice(exportedName.length)) && name.startsWith(exportedName) ? { name, exportedName } : undefined;
}

/**
 * Writes the identifiers of a declaration as the bundler of the declarations writes the source they come from, to compare
 * the copies of a declaration in two files: it renames a name declared twice in a file with a suffix (`NoArgsVoidFunction_2`),
 * and an entry point exports some internal declarations under a name starting with `_` (`_DIRECTIVE_ORDER`).
 *
 * @param text The text of the declaration.
 * @returns The text, each identifier without leading `_` nor numeric suffix.
 */
function normalizeNames(text: string): string {
  return text.replace(/\b_*([A-Za-z$][\w$]*?)(?:_\d+)?\b/g, '$1');
}

/**
 * Removes the declarations a declaration file does not export and does not reference any more, such as the ones only the copies
 * replaced by `importFromEntryPoint` used: the bundler writes only the declarations an entry point reaches, so one left
 * without references belonged to a removed copy. Repeated until none is left, since removing one can leave another without references.
 *
 * @param path Path of the declaration file.
 * @param content Content of the declaration file.
 * @returns The content without the declarations no longer referenced.
 */
function removeUnreferencedDeclarations(path: string, content: string): string {
  let result = content;
  let unreferenced: Declaration[];
  do {
    const source = ts.createSourceFile(path, result, ts.ScriptTarget.Latest, true);
    const references = countReferences(source);
    unreferenced = readDeclarations(path, result).filter(declaration => !declaration.exported && !references.get(declaration.name));
    // Removed from the last one, so that the positions of the previous ones stay valid
    for (let i = unreferenced.length - 1; i >= 0; i--) {
      const { statement } = unreferenced[i];
      result = result.slice(0, statement.getFullStart()) + result.slice(statement.getEnd());
    }
  } while (unreferenced.length);

  return result;
}

/**
 * Counts the identifiers of a declaration file by name, leaving out the names of the top-level declarations themselves.
 *
 * @param source The declaration file.
 * @returns The number of references to each name.
 */
function countReferences(source: ts.SourceFile): Map<string, number> {
  const declarationNames = new Set<ts.Node>();
  for (let i = 0; i < source.statements.length; i++) {
    const name = nameNodeOf(source.statements[i]);
    if (name) {
      declarationNames.add(name);
    }
  }

  const references = new Map<string, number>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && !declarationNames.has(node)) {
      references.set(node.text, (references.get(node.text) ?? 0) + 1);
    }

    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return references;
}

/**
 * Reads the named top-level declarations of a declaration file.
 *
 * @param path Path of the declaration file.
 * @param content Content of the declaration file.
 * @returns The declarations, in the order they are written.
 */
function readDeclarations(path: string, content: string): Declaration[] {
  const source = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true);
  const declarations = new Array<Declaration>();
  for (let i = 0; i < source.statements.length; i++) {
    const statement = source.statements[i];
    const name = nameOf(statement);
    if (name) {
      const exported = ts.canHaveModifiers(statement) && !!ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
      declarations.push({ name, exported, text: statement.getText(source).replace(/^export /, ''), statement });
    }
  }

  return declarations;
}

/**
 * Reads the name of a top-level declaration.
 *
 * @param statement The statement declaring it.
 * @returns The name, or `undefined` for a statement declaring no single name (imports, `declare global`, re-exports).
 */
function nameOf(statement: ts.Statement): string | undefined {
  return nameNodeOf(statement)?.text;
}

/**
 * Reads the identifier naming a top-level declaration.
 *
 * @param statement The statement declaring it.
 * @returns The identifier, or `undefined` for a statement declaring no single name (imports, `declare global`, re-exports).
 */
function nameNodeOf(statement: ts.Statement): ts.Identifier | undefined {
  if (ts.isVariableStatement(statement)) {
    const { declarations } = statement.declarationList;
    return declarations.length === 1 && ts.isIdentifier(declarations[0].name) ? declarations[0].name : undefined;
  }

  const isNamed = ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isClassDeclaration(statement)
    || ts.isFunctionDeclaration(statement) || ts.isEnumDeclaration(statement);
  return isNamed ? statement.name : undefined;
}

/**
 * Reads the `declare global` blocks of a declaration file.
 *
 * @param source The declaration file.
 * @returns The blocks, in the order they are written.
 */
function getGlobalBlocks(source: ts.SourceFile): ts.Statement[] {
  return source.statements.filter(statement => ts.isModuleDeclaration(statement) && (statement.flags & ts.NodeFlags.GlobalAugmentation) !== 0);
}

/**
 * Replaces the line endings of a text with `\n`, so that texts read from files written on different platforms compare equal.
 *
 * @param text The text.
 * @returns The text with `\n` as its only line ending.
 */
function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

/**
 * Removes the `declare global` blocks from a declaration file.
 *
 * @param filePath Path of the declaration file.
 * @param only The text of the blocks to remove: the other ones are kept. Every block is removed when omitted.
 */
function removeGlobalDeclarations(filePath: string, only?: Set<string>): void {
  const content = readFileSync(filePath, 'utf-8');
  const source = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
  const blocks = getGlobalBlocks(source).filter(block => !only || only.has(normalizeLineEndings(block.getText(source))));
  if (!blocks.length) {
    return;
  }

  // Removed from the last one, so that the positions of the previous ones stay valid
  let result = content;
  for (let i = blocks.length - 1; i >= 0; i--) {
    result = result.slice(0, blocks[i].getFullStart()) + result.slice(blocks[i].getEnd());
  }

  writeFileSync(filePath, result);
}
