import type { ElementNode, ExtensionSemanticToken } from '@xaendar/compiler/extension';
import { getI18nData } from '../utils/i18n-data/i18n-data.utils';

/**
 * What the editor colors in an element holding markers (`editor.element.semanticTokens`): the name of each `i18n` and
 * `i18n.<attribute>` attribute, which the grammar reads as any other attribute, as a `decorator`.
 *
 * @param element - The element.
 * @returns The tokens.
 */
export function colorI18nElement(element: ElementNode): ExtensionSemanticToken[] {
  const { i18n, i18nAttributes = [] } = getI18nData(element) ?? {};
  const tokens = new Array<ExtensionSemanticToken>();
  if (i18n) {
    tokens.push({ span: { start: i18n.span.start, end: i18n.span.start + 'i18n'.length }, type: 'decorator' });
  }

  for (let i = 0; i < i18nAttributes.length; i++) {
    const { span, attribute } = i18nAttributes[i];
    tokens.push({ span: { start: span.start, end: span.start + 'i18n.'.length + attribute.length }, type: 'decorator' });
  }

  return tokens;
}
