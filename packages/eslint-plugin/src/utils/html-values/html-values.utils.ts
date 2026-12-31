import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { isInterfaceDeclaration } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { getConstituents, getPropertyName } from '../signal-types/signal-types.utils';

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
 * Gives the texts a node has the browser read as HTML: `element.innerHTML = html`, `element.insertAdjacentHTML('beforeend', html)`,
 * `document.write(start, html)`.
 *
 * @param node - The node.
 * @param services - The source and the types.
 * @returns The expressions of the texts, none when the node writes no HTML.
 */
export function getHtmlValues(node: TSESTree.Node, services: RuleServices): readonly TSESTree.Node[] {
  if (node.type === AST_NODE_TYPES.AssignmentExpression) {
    return node.left.type === AST_NODE_TYPES.MemberExpression && HTML_PROPERTIES.test(getPropertyName(node.left) ?? '') ? [node.right] : [];
  }

  if (node.type !== AST_NODE_TYPES.CallExpression || node.callee.type !== AST_NODE_TYPES.MemberExpression) {
    return [];
  }

  const { callee, arguments: args } = node;
  const method = getPropertyName(callee);
  switch (method) {
    case 'write':
    case 'writeln':
      return isMethodOf('Document', method, callee.object, services) ? args : [];
    case 'setAttribute':
      return args.length > 1 && isSrcdoc(args[0], services) && isMethodOf('Element', method, callee.object, services) ? [args[1]] : [];
    default: {
      const position = HTML_METHODS.get(method);
      return position === undefined ? [] : args.slice(position, position + 1);
    }
  }
}

/**
 * Tells whether the method of an object is the one an interface of the DOM declares, for a name other objects have too: a
 * stream and a file have a `write`.
 *
 * @param owner - The name of the interface.
 * @param method - The name of the method.
 * @param object - The expression of the object.
 * @param services - The source and the types.
 * @returns `true` when one of the types of the object takes the method from the interface.
 */
function isMethodOf(owner: string, method: string, object: TSESTree.Node, services: RuleServices): boolean {
  return getConstituents(services.types.getTypeAtLocation(object)).some(type =>
    type.getProperty(method)?.declarations?.some(({ parent }) => isInterfaceDeclaration(parent) && parent.name.text === owner));
}

/**
 * Tells whether an expression is the name of the attribute holding the HTML of a frame, which the elements of HTML read in
 * any case.
 *
 * @param node - The expression.
 * @param services - The source and the types.
 * @returns `false` for a name known only at run time.
 */
function isSrcdoc(node: TSESTree.Node, services: RuleServices): boolean {
  const type = services.types.getTypeAtLocation(node);
  return type.isStringLiteral() && type.value.toLowerCase() === 'srcdoc';
}
