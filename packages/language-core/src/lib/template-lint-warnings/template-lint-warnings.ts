import { type ASTNode, type AttributeNode, type ComponentOrDirectiveMetadata, type ElementNode, type ExtensionRegistry, type ForNode, getTemplateSpan, isNativeTag, validateExpression, walkTemplate } from '@xaendar/compiler';
import { matchesCustomElementPattern } from '@xaendar/internals';
import { isArrayLiteralExpression, isIdentifier, isNumericLiteral } from 'typescript';
import { getAccessibilityWarnings } from '../template-accessibility-warnings/template-accessibility-warnings';
import { checkAttributeNames } from '../template-attribute-warnings/template-attribute-warnings';
import type { TemplateWarning } from '../types/template-warning.type';

/**
 * A `{ expression }` written in the text of an attribute, or the `{{ expression }}` of other frameworks.
 */
const WRITTEN_INTERPOLATION = /\{\{([^{}]+)\}\}|\{([^{}]+)\}/g;
/**
 * The native elements whose state (what the user typed or chose) lives in the element.
 */
const FIELDS: ReadonlySet<string> = new Set(['input', 'select', 'textarea']);

/**
 * Finds what a template compiles with, but most likely does not mean, the same warnings for the terminal and for the
 * editor:
 *
 * - a `{ expression }` beside a text in an attribute (`href="/users/{ id() }"`), written as it is: an attribute holds
 *   either a text or one expression;
 * - a `@for` tracking the index of rows which hold a field: adding, removing or sorting the items leaves what the user
 *   wrote in each row in its place, with another item. A `track ($index)` between parentheses is on purpose;
 * - a tag of no element (`<usercard>`): the browser renders its content alone;
 * - a mistyped input or attribute, or one written as in another framework (see `checkAttributeNames`);
 * - what keeps a part of the page from who does not see it, or uses the keyboard (see `getAccessibilityWarnings`).
 *
 * @param ast - The top-level nodes of the template.
 * @param metadatas - The metadata of the components and directives the template imports.
 * @param registry - The compiler extensions, which tell what the nodes of an extension hold.
 * @param customElements - The patterns of the tags the templates use without importing them (`customElements` of
 *   `xaendar.json`): none is reported, an element browsers have and the compiler does not know yet included.
 * @returns The warnings, in the order of the template for each kind.
 */
export function getTemplateLintWarnings(ast: readonly ASTNode[], metadatas: readonly ComponentOrDirectiveMetadata[], registry?: ExtensionRegistry, customElements: readonly string[] = []): TemplateWarning[] {
  const warnings = new Array<TemplateWarning>();
  walkTemplate(ast, metadatas, {
    attribute: node => checkAttribute(node, warnings),
    forBlock: node => checkTrack(node, registry, warnings),
    element: (node, component) => {
      checkTag(node, customElements, warnings);
      checkAttributeNames(node, component, warnings);
    }
  }, false, registry);
  return warnings.concat(getAccessibilityWarnings(ast, registry));
}

/**
 * Warns about a tag of no element. One holding a hyphen is a component, or a custom element, which the compiler looks for.
 *
 * @param element - The element.
 * @param customElements - The patterns of the tags the project declares.
 * @param warnings - The warnings, filled.
 */
function checkTag({ tagName, nameSpan }: ElementNode, customElements: readonly string[], warnings: TemplateWarning[]): void {
  if (!tagName.includes('-') && !isNativeTag(tagName) && !matchesCustomElementPattern(tagName, customElements)) {
    warnings.push({ span: nameSpan, message: `<${tagName}> is no element of HTML, SVG or MathML: the browser renders its content alone, with no style nor behavior. Write the selector of a component, which holds a hyphen, or an element that exists. If browsers have it, list it in customElements of xaendar.json.` });
  }
}

/**
 * Warns about the expressions written in the text of an attribute. The braces of anything else (`{"id": 1}`, `{0}`) are
 * text.
 *
 * N.B. Deliberate: each expression is parsed once, and only the first warning of the attribute holds the whole value, whose
 * fix corrects them all: the value read or written again for each expression would make the cost grow with its square.
 *
 * @param attribute - The attribute.
 * @param warnings - The warnings, filled.
 */
function checkAttribute({ name, value, valueSpan }: AttributeNode, warnings: TemplateWarning[]): void {
  if (typeof value !== 'string' || !valueSpan) {
    return;
  }

  // The character references of the value (`&amp;`) are decoded, so a piece of it may not be where it is written
  const exact = valueSpan.end - valueSpan.start === value.length;
  const first = warnings.length;
  const template = value.replaceAll(WRITTEN_INTERPOLATION, (text, doubled: string | undefined, single: string | undefined, index: number) => {
    const source = doubled ?? single!;
    if (!readsName(source)) {
      return text;
    }

    const span = exact ? { start: valueSpan.start + index, end: valueSpan.start + index + text.length } : valueSpan;
    warnings.push({ span, message: `${text} is written as text: an attribute holds either a text or one expression.` });
    return `\${${source.trim()}}`;
  });

  if (warnings.length > first) {
    const { span, message } = warnings[first];
    warnings[first] = { span, message: `${message} Write ${name}="{ \`${template}\` }", or, to keep the braces, ${name}="{ '${value.replaceAll('\'', '\\\'')}' }".` };
  }
}

/**
 * Tells whether a source between braces is an expression reading a name (`id()`, `user.name`).
 *
 * @param source - The source.
 * @returns `true` for an expression reading a name.
 */
function readsName(source: string): boolean {
  if (!/^\s*[\p{ID_Start}$_]/u.test(source)) {
    return false;
  }

  try {
    validateExpression(source);
    return true;
  } catch {
    return false;
  }
}

/**
 * Warns about a `@for` tracking the index of rows which hold a field, not a component, whose state is
 * often its position. The rows of a list written in the template never
 * change place.
 *
 * @param node - The `@for`.
 * @param registry - The compiler extensions.
 * @param warnings - The warnings, filled.
 */
function checkTrack({ trackExpression, iterableExpression, implicitAliases, children }: ForNode, registry: ExtensionRegistry | undefined, warnings: TemplateWarning[]): void {
  // The default expression is not written in the template
  const span = getTemplateSpan(trackExpression);
  if (!span || !isIdentifier(trackExpression) || (trackExpression.text !== '$index' && trackExpression.text !== implicitAliases.get('$index')) || isArrayLiteralExpression(iterableExpression) || isNumericLiteral(iterableExpression)) {
    return;
  }

  let field: string | undefined;
  walkTemplate(children, [], {
    element: ({ tagName }) => {
      if (FIELDS.has(tagName)) {
        field ??= tagName;
      }
    }
  }, false, registry);
  if (field) {
    warnings.push({
      span,
      message: `The rows are tracked by their index: when the items are sorted, or one is added or removed before others, <${field}> keeps what the user wrote for another item. Track a key of the item, as in track item.id, or write track (${trackExpression.text}) when the items never change place.`
    });
  }
}
