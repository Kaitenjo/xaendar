import { toStringLiteral } from '../../../generator/utils/generator/generator.utils';
import type { CompilerContext } from '../../../models/compiler-context/compiler-context.model';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { visitNodes } from '../../../type-checker/utils/visit-nodes/visit-nodes.utils';
import type { ExtensionRegistry } from '../../registry/extension-registry.model';
import type { ExtensionRuntimeImport } from '../../types/extension-runtime-import.type';

/**
 * Finds the imports of the helpers the code generated for a template names, as its extensions declare them
 * (`runtimeImports`), only for the extensions the template holds a node of, and, for an import naming the kinds of the
 * nodes that need it, only when it holds one of them: a template using none imports nothing more than it does without
 * extensions.
 *
 * @param ast - The top-level nodes of the template.
 * @param registry - The extensions.
 * @param target - Whether the code is the one of the browser or of the server.
 * @returns The imports, one per module of each extension.
 */
export function getRuntimeImports(ast: readonly ASTNode[], registry: ExtensionRegistry, target: 'client' | 'server'): ExtensionRuntimeImport[] {
  if (registry.isEmpty) {
    return [];
  }

  const used = new Map<string, Set<string>>();
  visitNodes(ast, node => {
    if (node.type === ASTNodeType.Extension) {
      const kinds = used.get(node.extension);
      if (kinds) {
        kinds.add(node.kind);
      } else {
        used.set(node.extension, new Set([node.kind]));
      }
    }
  }, registry);

  return registry.getRuntimeImports(target, used);
}

/**
 * Writes the imports {@link getRuntimeImports} finds, for the code of the template.
 *
 * @example
 * getRuntimeImportLines(parseTemplate('@shout (name) { }', registry), registry, 'client'); // ["import { _shout } from '@acme/fake/runtime';"]
 *
 * @param ast - The top-level nodes of the template.
 * @param registry - The extensions.
 * @param target - Whether the code is the one of the browser or of the server.
 * @returns The import declarations, one per module of each extension.
 */
export function getRuntimeImportLines(ast: readonly ASTNode[], registry: ExtensionRegistry, target: 'client' | 'server'): string[] {
  return getRuntimeImports(ast, registry, target).map(({ module, names }) => toImportLine(module, names));
}

/**
 * Writes the imports of the functions the code of a template calls besides the ones every template imports (see
 * `CompilerContext.addRuntimeHelper`), once the code is generated.
 *
 * @param context - The root context of the template.
 * @returns The import declarations, one per module: none for nearly every template.
 */
export function getRuntimeHelperLines(context: Pick<CompilerContext, 'runtimeHelpers'>): string[] {
  return Array.from(context.runtimeHelpers, ([module, names]) => toImportLine(module, [...names]));
}

/**
 * Writes the import of some names of a module.
 *
 * @param module - The module.
 * @param names - The names.
 * @returns The import declaration.
 */
function toImportLine(module: string, names: readonly string[]): string {
  return `import { ${names.join(', ')} } from ${toStringLiteral(module)};`;
}
