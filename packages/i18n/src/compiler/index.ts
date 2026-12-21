/*
  The entry `@xaendar/i18n/compiler`, for Node: the compiler extension of the package, and what the tools reading the
  messages of the templates use. The main entry of the package, which an application bundles, imports none of it.
*/
import { i18nExtension } from './constants/i18n-extension.constant';

export { I18N_EXTENSION_NAME } from './constants/i18n-extension-name.constant';
export { i18nExtension } from './constants/i18n-extension.constant';
export type { I18nAttributeMarker } from './types/i18n-attribute-marker.type';
export type { I18nElementData } from './types/i18n-element-data.type';
export type { I18nMarker } from './types/i18n-marker.type';
export type { I18nMessage } from './types/i18n-message.type';
export type { I18nPlaceholder } from './types/i18n-placeholder.type';
export { getI18nData } from './utils/i18n-data/i18n-data.utils';
export { extractMessages, findConflictingMessages } from './utils/message-extraction/message-extraction.utils';

// The module the compiler loads from `xaendar.compilerExtension`: its default export is the extension
export default i18nExtension;
