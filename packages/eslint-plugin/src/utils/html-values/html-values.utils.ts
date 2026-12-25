import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getPropertyName } from '../signal-types/signal-types.utils';

/**
 * The properties the browser reads as HTML.
 */
const HTML_PROPERTIES = /^(?:innerHTML|outerHTML|srcdoc)$/;

/**
 * The methods the browser reads the text of as HTML, with the position of the text.
 */
const HTML_METHODS: ReadonlyMap<string | undefined, number> = new Map([
  ['createContextualFragment', 0],
  ['insertAdjacentHTML', 1],
  ['parseHTMLUnsafe', 0],
  ['setHTMLUnsafe', 0]
]);

/**
 * Gives the text a node has the browser read as HTML: `element.innerHTML = html`, `element.insertAdjacentHTML('beforeend', html)`.
 *
 * @param node - The node.
 * @returns The expression of the text, `undefined` when the node writes no HTML.
 */
export function getHtmlValue(node: TSESTree.Node): TSESTree.Node | undefined {
  if (node.type === AST_NODE_TYPES.AssignmentExpression) {
    return node.left.type === AST_NODE_TYPES.MemberExpression && HTML_PROPERTIES.test(getPropertyName(node.left) ?? '') ? node.right : undefined;
  }

  const position = node.type === AST_NODE_TYPES.CallExpression && node.callee.type === AST_NODE_TYPES.MemberExpression ? HTML_METHODS.get(getPropertyName(node.callee)) : undefined;
  return position === undefined ? undefined : (node as TSESTree.CallExpression).arguments[position];
}
