import { getNodeScopes } from '../../../extension/utils/node-scopes/node-scopes.utils';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import { getChildrenNamespace, getElementNamespace } from '../../../utils/element-namespace/element-namespace.utils';
import type { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { ConditionalBindingBranchNode } from '../../types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';
import type { ElseIfNode } from '../../types/nodes/else-if-node.type';
import type { ElseNode } from '../../types/nodes/else-node.type';
import type { ForNode } from '../../types/nodes/for-node.type';
import type { IfNode } from '../../types/nodes/if-node.type';
import type { ScopeDeclarationVisitor } from '../../types/scope-declaration-visitor.type';
import type { Span } from '../../../types/span.type';
import { FOR_IMPLICIT_VARIABLES } from '../for-variables/for-variables.utils';

/**
 * Visits the names a scope of a template declares, in the order they are written, which are visible in the whole of it,
 * before their declaration too: the element refs of its elements, its templates and its `@let`s, however deeply
 * nested, since an element doesn't open a scope. A control-flow block, the content of an element a structural directive is applied to and the content of a
 * template are scopes of their own, whose declarations are not visited.
 *
 * @example
 * // Visits #name, declared inside the <label>, but not #inner, declared in the scope of the @if
 * visitScopeDeclarations(parseTemplate('<label><input #name /></label> @if (open()) { <input #inner /> }'), 'html', visitor);
 *
 * @param nodes - The nodes of the scope.
 * @param namespace - The namespace the nodes of the scope are created in.
 * @param visitor - The callbacks to invoke.
 */
export function visitScopeDeclarations(nodes: readonly ASTNode[], namespace: ElementNamespace, visitor: ScopeDeclarationVisitor): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case ASTNodeType.Element: {
        const elementNamespace = getElementNamespace(node.tagName, namespace);
        if (node.ref) {
          visitor.ref?.(node, node.ref, elementNamespace);
        }

        if (!isStructuralElement(node)) {
          visitScopeDeclarations(node.children, getChildrenNamespace(node.tagName, elementNamespace, node.attributes), visitor);
        }
        break;
      }

      case ASTNodeType.Template:
        visitor.template?.(node, namespace);
        break;

      case ASTNodeType.Let:
        visitor.let?.(node);
        break;
    }
  }
}

/**
 * Rejects a name declared twice in one scope of a template, which would name two values there: two `@let`, two element
 * refs, a ref and a `@let`, a declaration named like a variable of the block or of the template opening the scope (the
 * item, the aliases and the implicit variables of a `@for`, the parameters of a template, the error of a `@catch` or
 * of an `@error`). Templates may share a name, as the columns given to a table do: reading it is an error of the
 * type-check. A scope nested into another one may declare a name of it again, hiding it.
 *
 * @param nodes - The top-level nodes of the template.
 * @param registry - The extensions, which tell the scopes their nodes open.
 * @throws When a name is declared twice in one scope, on the second declaration.
 */
export function assertUniqueDeclarations(nodes: readonly ASTNode[], registry?: ExtensionRegistry): void {
  assertUniqueInScope(nodes, new Map(), registry);
}

/**
 * Describes a name declared twice in one scope (see {@link assertUniqueDeclarations}).
 *
 * @param name - The name.
 * @param first - What declares it first, e.g. `a @let`.
 * @param second - What declares it again, e.g. `an element ref`.
 * @returns The message of the error.
 */
export function describeDuplicate(name: string, first: string, second: string): string {
  return `'${name}' is declared twice in the same scope, as ${first} and as ${second}: give one of them another name.`;
}

/**
 * Checks the declarations of a scope, then the scopes nested into it (see {@link assertUniqueDeclarations}).
 *
 * @param nodes - The nodes of the scope.
 * @param declared - What the block or the template opening the scope declares, by name.
 * @param registry - The extensions.
 */
function assertUniqueInScope(nodes: readonly ASTNode[], declared: Map<string, string>, registry?: ExtensionRegistry): void {
  // The namespaces of the elements don't matter here
  visitScopeDeclarations(nodes, 'html', {
    ref: (_element, { name, nameSpan }) => declare(declared, name, 'an element ref', nameSpan),
    template: ({ declaration: { name, nameSpan } }) => declare(declared, name, 'a template', nameSpan),
    let: ({ name, nameSpan }) => declare(declared, name, 'a @let', nameSpan)
  });

  assertUniqueInNested(nodes, registry);
}

/**
 * Records a name a scope declares (see {@link assertUniqueDeclarations}).
 *
 * @param declared - What the scope declares, by name.
 * @param name - The name.
 * @param role - What declares it, e.g. `a @let`.
 * @param span - The span of the name.
 * @throws When the scope already declares the name, unless both are templates.
 */
function declare(declared: Map<string, string>, name: string, role: string, span: Span): void {
  const first = declared.get(name);
  if (first && (first !== role || role !== 'a template')) {
    throw new Error(describeDuplicate(name, first, role), { cause: span });
  }

  declared.set(name, role);
}

/**
 * Checks the scopes nested into the nodes of a scope, in the blocks, in the templates and in the content of the
 * elements a structural directive is applied to, each one with what opens it declares (see
 * {@link assertUniqueDeclarations}).
 *
 * @param nodes - The nodes.
 * @param registry - The extensions.
 */
function assertUniqueInNested(nodes: readonly ASTNode[], registry?: ExtensionRegistry): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case ASTNodeType.Element:
        if (isStructuralElement(node)) {
          assertUniqueInScope(node.children, new Map(), registry);
        } else {
          assertUniqueInNested(node.children, registry);
        }
        break;

      case ASTNodeType.If:
        assertUniqueInBranches(node, registry);
        break;

      case ASTNodeType.For:
        assertUniqueInScope(node.children, declareForVariables(node), registry);
        if (node.empty) {
          assertUniqueInScope(node.empty.children, new Map(), registry);
        }
        break;

      case ASTNodeType.Switch:
        for (let j = 0; j < node.children.length; j++) {
          assertUniqueInScope(node.children[j].children, new Map(), registry);
        }
        break;

      case ASTNodeType.Hydrate:
        assertUniqueInScope(node.children, new Map(), registry);
        break;

      case ASTNodeType.Client:
        assertUniqueInScope(node.children, new Map(), registry);
        if (node.placeholder) {
          assertUniqueInScope(node.placeholder.children, new Map(), registry);
        }
        break;

      case ASTNodeType.Try:
        assertUniqueInScope(node.children, new Map(), registry);
        assertUniqueInScope(node.catch.children, declareError(node.catch.name, '@catch'), registry);
        break;

      case ASTNodeType.Defer:
        assertUniqueInScope(node.children, new Map(), registry);
        for (const part of [node.placeholder, node.loading]) {
          if (part) {
            assertUniqueInScope(part.children, new Map(), registry);
          }
        }

        if (node.error) {
          assertUniqueInScope(node.error.children, declareError(node.error.name, '@error'), registry);
        }
        break;

      case ASTNodeType.Await:
        assertUniqueInScope(node.children, new Map(), registry);
        if (node.loading) {
          assertUniqueInScope(node.loading.children, new Map(), registry);
        }

        if (node.error) {
          assertUniqueInScope(node.error.children, declareError(node.error.name, '@error'), registry);
        }
        break;

      case ASTNodeType.Template:
        assertUniqueInScope(node.children, new Map(node.parameters.map(({ name }) => [name, 'a parameter of the template'])), registry);
        break;

      // The scopes a node of an extension opens, with the variables it declares
      case ASTNodeType.Extension: {
        const { scopes } = getNodeScopes(node, registry);
        for (let j = 0; j < scopes.length; j++) {
          const { nodes: scopeNodes, variables = [] } = scopes[j];
          assertUniqueInScope(scopeNodes, new Map(variables.map(({ name, role }) => [name, role])), registry);
        }
        break;
      }

      default:
        // The other nodes open no scope
        break;
    }
  }
}

/**
 * Checks the branches of an `@if` chain, each one a scope of its own (see {@link assertUniqueDeclarations}).
 *
 * @param node - The `@if`, `@else if` or `@else` branch, followed by the next ones.
 * @param registry - The extensions.
 */
function assertUniqueInBranches(node: IfNode | ElseIfNode | ElseNode, registry?: ExtensionRegistry): void {
  assertUniqueInScope(node.children, new Map(), registry);
  if (node.type !== ASTNodeType.Else && node.alternate) {
    assertUniqueInBranches(node.alternate, registry);
  }
}

/**
 * Lists the variables a `@for` declares in its body, whether the body reads them or not: the item, the aliases and the
 * implicit variables keeping their own name.
 *
 * @param node - The `@for`.
 * @returns What declares each variable, by name.
 */
function declareForVariables({ itemAlias, implicitAliases }: ForNode): Map<string, string> {
  const declared = new Map<string, string>();
  if (itemAlias) {
    declared.set(itemAlias, 'the item of the @for');
  }

  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    const implicit = FOR_IMPLICIT_VARIABLES[i];
    const alias = implicitAliases.get(implicit);
    declared.set(alias ?? implicit, alias ? `the alias of ${implicit}` : `the implicit variable ${implicit} of the @for`);
  }

  return declared;
}

/**
 * Lists the variable a block receiving an error declares: the error, under the name it gives it.
 *
 * @param name - The name of the error, `undefined` for a block not naming it.
 * @param keyword - The keyword of the block, `@catch` or `@error`.
 * @returns What declares the error, by name.
 */
function declareError(name: string | undefined, keyword: string): Map<string, string> {
  return new Map(name ? [[name, `the error of ${keyword}`]] : []);
}

/**
 * Tells whether a structural directive is applied to an element, directly or by one of its conditional bindings: the
 * element may then not be rendered, and its content is a scope of its own, created and destroyed with it.
 *
 * @param element - The structural directives and the conditional bindings of the element, or of a branch of one of them.
 * @returns `true` if a structural directive is applied, `false` otherwise.
 */
export function isStructuralElement({ structuralDirectives, conditionalBindings }: Pick<ConditionalBindingBranchNode, 'structuralDirectives' | 'conditionalBindings'>): boolean {
  return !!structuralDirectives.length || conditionalBindings.some(appliesStructuralDirectives);
}

/**
 * Tells whether a conditional binding applies a structural directive, in one of its branches or in the conditional
 * bindings nested in them.
 *
 * @param conditionalBinding - The conditional binding.
 * @returns `true` if it applies a structural directive, `false` otherwise.
 */
function appliesStructuralDirectives({ branches }: ConditionalBindingNode): boolean {
  return branches.some(isStructuralElement);
}
