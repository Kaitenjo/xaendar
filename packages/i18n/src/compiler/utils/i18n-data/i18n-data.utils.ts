import { getElementData, type ElementNode } from '@xaendar/compiler/extension';
import { I18N_EXTENSION_NAME } from '../../constants/i18n-extension-name.constant';
import type { I18nElementData } from '../../types/i18n-element-data.type';

/**
 * Reads the markers an element holds.
 *
 * @param element - The element.
 * @returns The markers, `undefined` for an element with none.
 */
export function getI18nData(element: Pick<ElementNode, 'extensions'>): I18nElementData | undefined {
  return getElementData<I18nElementData>(element, I18N_EXTENSION_NAME);
}
