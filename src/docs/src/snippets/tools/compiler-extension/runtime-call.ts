import {
  ASTNodeType,
  createRuntimeCall,
  defineExtension,
  EXTENSION_API_VERSION,
  toStringLiteral,
  type ASTNode
} from '@xaendar/compiler/extension';

/**
 * The function the generated code imports and calls: `loud(text: string): string` of the runtime of the extension.
 */
const LOUD = { module: '@acme/loud/runtime', name: 'loud' };

/**
 * Has the browser and the server call `loud` for each static `title` and each interpolation in an element.
 */
function transform(nodes: ASTNode[]): ASTNode[] {
  return nodes.map(node => {
    if (node.type === ASTNodeType.Interpolation) {
      // { user.name } becomes loud(user.name), the expression keeping its place in the template
      return createRuntimeCall(LOUD, ['__text'], node.span, { __text: node });
    }

    if (node.type === ASTNodeType.Element) {
      for (const attribute of node.attributes) {
        if (attribute.name === 'title' && typeof attribute.value === 'string') {
          // title="Welcome" becomes a binding: loud('Welcome')
          attribute.value = { ...createRuntimeCall(LOUD, [toStringLiteral(attribute.value)], attribute.span), replacesText: true };
        }
      }

      node.children = transform(node.children);
    }

    return node;
  });
}

export default defineExtension({ name: '@acme/loud', apiVersion: EXTENSION_API_VERSION, transform });
