import {
  ASTNodeType,
  defineExtension,
  EXTENSION_API_VERSION,
  getElementData,
  type ASTNode,
  type ExtensionElementAttributes,
  type ExtensionElementContent
} from '@xaendar/compiler/extension';

/**
 * The name of the extension, the key of what it keeps in the elements.
 */
const NAME = '@acme/audit';

/**
 * What the extension keeps of an audited element: the label of its `audit` attribute.
 */
export type AuditData = { readonly label: string };

/**
 * Takes the `audit` attribute out of the attributes of the element, once all are read: it is no attribute of the DOM, so
 * no stage after the parser sees it, and the code generated is the one of the element without it.
 */
function takeAudit({ tagName, attributes }: ExtensionElementAttributes): AuditData | undefined {
  const attribute = attributes.find(({ name }) => name === 'audit' || name.startsWith('audit.'));
  if (!attribute) {
    return undefined;
  }

  if (attribute.name !== 'audit' || typeof attribute.value !== 'string' || !attribute.value) {
    throw new Error(`audit on <${tagName}> takes a static label: write <${tagName} audit="save-order">`, { cause: attribute.span });
  }

  attributes.splice(attributes.indexOf(attribute), 1);
  return { label: attribute.value };
}

/**
 * Finds an audited element in some nodes and in their content.
 */
function findAudited(nodes: readonly ASTNode[]): boolean {
  return nodes.some(node => node.type === ASTNodeType.Element && (getElementData<AuditData>(node, NAME) !== undefined || findAudited(node.children)));
}

/**
 * Checks the content of an audited element, once its children are parsed: it holds no other audited element.
 */
function assertNoNestedAudit({ tagName, nameSpan, children }: ExtensionElementContent): void {
  if (findAudited(children)) {
    throw new Error(`<${tagName}> is audited and holds an audited element: audit the outer element, or the inner one`, { cause: nameSpan });
  }
}

export default defineExtension({
  name: NAME,
  apiVersion: EXTENSION_API_VERSION,
  element: { names: ['audit'], attributes: takeAudit, content: assertNoNestedAudit }
});
