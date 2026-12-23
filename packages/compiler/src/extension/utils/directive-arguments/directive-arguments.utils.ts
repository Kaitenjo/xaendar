import type { CallExpression } from 'typescript';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';
import type { DirectiveNode } from '../../../parser/types/nodes/directive-node.type';
import type { ImportNode } from '../../../parser/types/nodes/import-node.type';
import type { ImportSpecifier } from '../../../parser/types/nodes/import-specifier.type';
import type { StructuralDirectiveNode } from '../../../parser/types/nodes/structural-directive-node.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { getTemplateSpan } from '../../../parser/utils/expression-validator/expression-validator';
import type { DirectiveArgumentCheck } from '../../../type-checker/types/directive-argument-check.type';
import type { DirectiveMetadata } from '../../../types/directive-metadata.type';
import type { LibraryDirectiveMetadata } from '../../../types/library-directive-metadata.type';
import type { ExtensionRegistry } from '../../registry/extension-registry.model';
import type { ExtensionDirectiveEntry } from '../../types/extension-directive-entry.type';
import type { ExtensionDirectiveUse } from '../../types/extension-directive-use.type';

/**
 * What the search of a directive reads of an `@import` statement, which the ones of a template that cannot be parsed have too.
 */
type DirectiveImport = Pick<ImportNode, 'path'> & { readonly specifiers: readonly Pick<ImportSpecifier, 'imported'>[] };

/**
 * Finds what the extensions know of a directive a template uses, by the class and the module it comes from:
 * - a directive of a compiled library is the one of the package declaring its class, whichever entry of the package or scope
 *   gives it to the template;
 * - any other one is the class the template imports by its name from that very module, or a scope does for it. A template
 *   importing two classes of that name from two modules leaves them to the type-check alone: nothing tells which is which.
 *
 * @param metadata - The metadata of the directive.
 * @param imports - The `@import` statements of the template.
 * @param registry - The extensions.
 * @returns What each extension knows, `undefined` when none knows the directive.
 */
export function findDirectiveEntries(metadata: DirectiveMetadata | LibraryDirectiveMetadata, imports: readonly DirectiveImport[], registry: ExtensionRegistry): ExtensionDirectiveEntry[] | undefined {
  const candidates = registry.directives.get(metadata.className);
  if (!candidates) {
    return undefined;
  }

  let entries: ExtensionDirectiveEntry[];
  if ('library' in metadata) {
    const { name } = metadata.library;
    entries = candidates.filter(({ directive: { module } }) => module === name || module.startsWith(`${name}/`));
  } else {
    const paths = metadata.scope ? [metadata.scope.path] : findImportPaths(metadata.className, imports);
    entries = paths.length === 1 ? candidates.filter(({ directive: { module } }) => module === paths[0]) : [];
  }

  return entries.length ? entries : undefined;
}

/**
 * Lists the modules a template imports a class from, by the name they export it with.
 *
 * @param className - The name of the class.
 * @param imports - The `@import` statements of the template.
 * @returns The paths, once each.
 */
function findImportPaths(className: string, imports: readonly DirectiveImport[]): string[] {
  const paths = new Set<string>();
  for (let i = 0; i < imports.length; i++) {
    if (imports[i].specifiers.some(({ imported }) => imported === className)) {
      paths.add(imports[i].path);
    }
  }

  return [...paths];
}

/**
 * Collects the arguments written on a directive the extensions know, the ones of the branches of its conditional bindings
 * included.
 *
 * @param node - The directive.
 * @param tagName - The tag name of the element it is applied to.
 * @param metadata - The metadata of the directive.
 * @param entries - What the extensions know of it.
 * @returns The arguments, in the order they are written, but for the ones of the conditional bindings, which come last.
 */
export function collectDirectiveArguments(node: DirectiveNode | StructuralDirectiveNode, tagName: string, metadata: DirectiveMetadata, entries: readonly ExtensionDirectiveEntry[]): DirectiveArgumentCheck[] {
  const checks = new Array<DirectiveArgumentCheck>();
  const directive: ExtensionDirectiveUse = {
    name: metadata.className,
    selector: node.selector,
    selectorSpan: node.selectorSpan,
    structural: node.type === ASTNodeType.StructuralDirective,
    tagName
  };

  const collect = (attributes: readonly AttributeNode[], conditional: boolean): void => {
    for (let i = 0; i < attributes.length; i++) {
      const { name, nameSpan, span, value, valueSpan, twoWay } = attributes[i];
      if (!metadata.properties.has(name)) {
        continue;
      }

      const isStatic = typeof value === 'string';
      checks.push({
        argument: {
          name,
          nameSpan,
          span,
          // A two-way binding holds the call the parser writes after the signal
          valueSpan: isStatic ? valueSpan : getTemplateSpan(twoWay ? (value.expression as CallExpression).expression : value.expression),
          text: isStatic ? value : undefined,
          expression: isStatic ? undefined : value.expression,
          twoWay: !!twoWay,
          conditional,
          directive
        },
        entries
      });
    }
  };

  const collectBranches = (bindings: readonly ConditionalBindingNode[]): void => {
    for (let i = 0; i < bindings.length; i++) {
      const { branches } = bindings[i];
      for (let j = 0; j < branches.length; j++) {
        collect(branches[j].attributes, true);
        collectBranches(branches[j].conditionalBindings);
      }
    }
  };

  collect(node.attributes, false);
  if (node.type === ASTNodeType.Directive) {
    collectBranches(node.conditionalBindings);
  }

  return checks;
}
