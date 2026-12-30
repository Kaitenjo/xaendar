import { scanElements } from '@xaendar/common';
import { type CallExpression, createSourceFile, forEachChild, isBinaryExpression, isCallExpression, isClassLike, isConditionalExpression, isFunctionLike, isIfStatement, isIterationStatement, isStringLiteralLike, isSwitchStatement, isTryStatement, type Node, ScriptTarget, SyntaxKind } from 'typescript';
import type { HtmlTagDescriptor, Rolldown } from 'vite';
import { NODE_MODULES_RE } from '../../costants/module-file-regex';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import { collectChunkFiles } from '../chunk-files/chunk-files.utils';

/**
 * What {@link findStartModules} reads of the context of a hook of the build.
 */
type ModuleGraph = Pick<Rolldown.PluginContext, 'getModuleIds' | 'getModuleInfo' | 'resolve'>;

/**
 * Finds the modules each entry of a build always loads on demand as it starts, one after the other: the ones `main.ts`
 * imports with an `import()` (`bootstrap.ts`), then the ones those import in turn (the root component). The pages of the
 * router, the content of a `@defer` and anything else an `import()` inside a function or a condition loads are left out.
 *
 * The files are read as they are written: in the code of the build Vite wrapped every `import()` in a function.
 *
 * @param context - The context of the hook, once the modules of the build are all known.
 * @param host - The host reading the files.
 * @returns The ids of the modules by the one of their entry, in the order they load; none for an entry loading no module so.
 */
export async function findStartModules(context: ModuleGraph, host: Pick<NodeCompilerHost, 'readFile'>): Promise<Map<string, string[]>> {
  const startModules = new Map<string, string[]>();
  for (const entry of context.getModuleIds()) {
    if (!context.getModuleInfo(entry)?.isEntry) {
      continue;
    }

    const found = new Array<string>();
    // The modules grow while they are read: a set gives the ones added too
    const modules = new Set([entry]);
    for (const id of modules) {
      const info = context.getModuleInfo(id);
      if (!info || NODE_MODULES_RE.test(id)) {
        continue;
      }

      info.importedIds.forEach(imported => modules.add(imported));
      const specifiers = info.dynamicallyImportedIds.length ? findStartImports(id, host.readFile(id) ?? '') : [];
      for (let i = 0; i < specifiers.length; i++) {
        const resolved = await context.resolve(specifiers[i], id);
        if (resolved && info.dynamicallyImportedIds.includes(resolved.id) && !modules.has(resolved.id)) {
          modules.add(resolved.id);
          found.push(resolved.id);
        }
      }
    }

    if (found.length) {
      startModules.set(entry, found);
    }
  }

  return startModules;
}

/**
 * Finds what the `import()`s a module always runs as it is evaluated import: the ones outside of any function, class,
 * condition and loop.
 *
 * @param path - The path of the module.
 * @param source - Its source.
 * @returns The specifiers, in their order.
 */
function findStartImports(path: string, source: string): string[] {
  const specifiers = new Array<string>();
  const visit = (node: Node): void => {
    if (isImportCall(node) && isStringLiteralLike(node.arguments[0])) {
      specifiers.push(node.arguments[0].text);
    }

    // What always runs of a node running the rest only at times
    const always = isIfStatement(node) || isSwitchStatement(node) ? node.expression
      : isConditionalExpression(node) ? node.condition
      : isBinaryExpression(node) && isLogicalOperator(node.operatorToken.kind) ? node.left
      : isTryStatement(node) ? node.tryBlock
      : undefined;
    if (always) {
      visit(always);
    } else if (!isFunctionLike(node) && !isClassLike(node) && !isIterationStatement(node, false)) {
      forEachChild(node, visit);
    }
  };
  visit(createSourceFile(path, source, ScriptTarget.Latest));
  return specifiers;
}

/**
 * Tells whether a node is an `import()`.
 *
 * @param node - The node.
 * @returns `true` for an `import()` with an argument.
 */
function isImportCall(node: Node): node is CallExpression {
  return isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword && node.arguments.length > 0;
}

/**
 * Tells whether an operator evaluates its right side only at times.
 *
 * @param operator - The operator.
 * @returns `true` for `&&`, `||` and `??`.
 */
function isLogicalOperator(operator: SyntaxKind): boolean {
  return operator === SyntaxKind.AmpersandAmpersandToken || operator === SyntaxKind.BarBarToken || operator === SyntaxKind.QuestionQuestionToken;
}

/**
 * Writes the links preloading the modules a page always loads as it starts, with what those import statically, so that the
 * browser asks for them all at once, not each once the one before ran. Their URLs start as the one Vite wrote for the
 * scripts of the page: with the `base`, a relative one included.
 *
 * @param html - The page, with the scripts Vite wrote.
 * @param entry - The chunk of the page.
 * @param bundle - The files of the build.
 * @param modules - The ids of the modules, as {@link findStartModules} gives them.
 * @returns The `<link rel="modulepreload">`s to add, none for a page whose scripts have other URLs.
 */
export function createStartPreloads(html: string, entry: Rolldown.OutputChunk, bundle: Rolldown.OutputBundle, modules: readonly string[]): HtmlTagDescriptor[] {
  const loaded = collectChunkFiles(bundle, entry.fileName, new Set());
  const urls = scanElements(html).map(({ attributes }) => (attributes.get('src') ?? attributes.get('href'))?.value).filter(url => url !== undefined);
  let base: string | undefined;
  for (const file of loaded) {
    base ??= urls.find(url => url.endsWith(file))?.slice(0, -file.length);
  }

  if (base === undefined) {
    return [];
  }

  const chunks = Object.values(bundle).filter(file => file.type === 'chunk');
  const files = new Set(loaded);
  for (let i = 0; i < modules.length; i++) {
    const id = modules[i];
    // The chunk made for the module, which may only export again what another one holds
    const chunk = chunks.find(({ facadeModuleId }) => facadeModuleId === id) ?? chunks.find(({ moduleIds }) => moduleIds.includes(id));
    if (chunk) {
      collectChunkFiles(bundle, chunk.fileName, files);
    }
  }

  return [...files].filter(file => !loaded.has(file)).map(file => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: base + file }, injectTo: 'head' }));
}
