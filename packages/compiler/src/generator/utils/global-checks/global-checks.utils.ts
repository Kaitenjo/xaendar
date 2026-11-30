import { SyntaxKind } from 'typescript';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';
import type { GeneratorContext } from '../../context/context';
import { collectTags } from '../deferred-modules/deferred-modules.utils';
import { toStringLiteral } from '../generator/generator.utils';

/**
 * Writes the check, in development, that the components and the directives a template uses without a scope are the
 * classes it imports (`_checkGlobals` of core): the import of each class, by name, from the module the template loads
 * anyway, and the call listing them, which runs once the module of the template is evaluated.
 *
 * Left out: the elements and the directives of a scope, the customized built-in elements, the classes of an
 * `@import lazy`, and the ones only the content of a `@hydrate` or a `@defer` renders, whose modules are loaded later.
 *
 * @param nodes - The nodes of the template.
 * @param generatorContext - The root generator context, holding the cache of the metadata.
 * @returns The lines of the check, `undefined` when the template uses no class to check.
 * @throws When the cache cannot read the metadata of a component or of a directive the template uses.
 */
export async function getGlobalChecks(nodes: readonly ASTNode[], generatorContext: GeneratorContext): Promise<string[] | undefined> {
  const { cache } = generatorContext;
  if (!cache) {
    return undefined;
  }

  const eager = new Set<string>();
  collectTags(nodes, eager, new Map(), generatorContext);
  const lazy = collectLazyNames(nodes);
  const lines = new Array<string>();
  const entries = new Array<string>();
  for (const selector of eager) {
    // A selector naming a scope is the class of the scope, created by its registry: nothing global to check
    const metadata = selector.includes(':') ? undefined : await cache.getOrInsert(selector);
    if (metadata && isChecked(metadata, selector, lazy)) {
      const local = `__global${entries.length}`;
      lines.push(`import { ${isDefaultExport(metadata) ? 'default' : metadata.className} as ${local} } from ${toStringLiteral(metadata.importPath ?? metadata.modulePath)};`);
      entries.push(`[${toStringLiteral(selector)}, ${local}]`);
    }
  }

  if (!entries.length) {
    return undefined;
  }

  /*
    The plugin of build-tools defines the flag as false in a build for production: the bundler drops the call and the
    imports it reads, so that the list costs nothing there. Where nothing defines it, core decides (see `DEV_MODE`)
  */
  lines.push(`if (typeof __XAENDAR_DEV__ !== 'boolean' || __XAENDAR_DEV__) {\n  _checkGlobals([${entries.join(', ')}]);\n}`);
  return lines;
}

/**
 * Tells whether the class of a component or of a directive is checked: of the kind its selector names, not a
 * customized built-in element, not imported lazily, with a module to import it from (the metadata a caller builds by
 * hand, without one, are not checked).
 *
 * @param metadata - The metadata.
 * @param selector - The selector it was read by.
 * @param lazy - The names the template imports lazily.
 * @returns `true` when it is checked.
 */
function isChecked(metadata: ComponentOrDirectiveMetadata, selector: string, lazy: ReadonlySet<string>): boolean {
  return metadata.type === (selector.startsWith('@@') ? 'directive' : 'component') && !(metadata.type === 'component' && metadata.extends) && !lazy.has(metadata.className) && !!(metadata.importPath ?? metadata.modulePath);
}

/**
 * Tells whether the module of a class of the project exports it as default, which the import names `default`.
 *
 * @param metadata - The metadata.
 * @returns `true` for a default export.
 */
function isDefaultExport(metadata: ComponentOrDirectiveMetadata): boolean {
  // A class of a compiled library has no nodes: its manifest exports it by name
  return 'typescriptNodes' in metadata && !!metadata.typescriptNodes?.klass.modifiers?.some(({ kind }) => kind === SyntaxKind.DefaultKeyword);
}

/**
 * Collects the names a template imports with `@import lazy`, whose modules something else loads.
 *
 * @param nodes - The nodes of the template.
 * @returns The imported names and the local ones.
 */
function collectLazyNames(nodes: readonly ASTNode[]): Set<string> {
  const names = new Set<string>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === ASTNodeType.Import && node.lazy) {
      for (let j = 0; j < node.specifiers.length; j++) {
        names.add(node.specifiers[j].imported);
        names.add(node.specifiers[j].local);
      }
    }
  }

  return names;
}
