import { toStringLiteral } from '../../../generator/utils/generator/generator.utils';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { visitNodes } from '../../../type-checker/utils/visit-nodes/visit-nodes.utils';
import type { ExtensionRegistry } from '../../registry/extension-registry.model';

/**
 * Writes the imports of the helpers the code generated for a template names, as its extensions declare them
 * (`runtimeImports`), only for the extensions the template holds a node of, and, for an import naming the kinds of the
 * nodes that need it, only when it holds one of them: a template using none imports nothing more than it does without
 * extensions.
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

  return registry.getRuntimeImports(target, used).map(({ module, names }) => `import { ${names.join(', ')} } from ${toStringLiteral(module)};`);
}
