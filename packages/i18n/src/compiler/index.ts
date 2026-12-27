/*
  The entry `@xaendar/i18n/compiler`, for Node: the compiler extension of the package, and what the tools reading the
  messages of the templates use. The main entry of the package, which an application bundles, imports none of it.
*/
import { i18nExtension } from './constants/i18n-extension.constant';

export type { CompiledCatalog } from '../types/compiled-catalog.type';
export type { CompiledMessage } from '../types/compiled-message.type';
export type { CompiledPart } from '../types/compiled-part.type';
export { I18N_EXTENSION_NAME } from './constants/i18n-extension-name.constant';
export { i18nExtension } from './constants/i18n-extension.constant';
export type { I18nAttributeMarker } from './types/i18n-attribute-marker.type';
export type { I18nBuildModeOptions } from './types/i18n-build-mode-options.type';
export type { I18nCatalogOptions } from './types/i18n-catalog-options.type';
export type { I18nElementData } from './types/i18n-element-data.type';
export type { I18nMarker } from './types/i18n-marker.type';
export type { I18nMessage } from './types/i18n-message.type';
export type { I18nRuntimeModeOptions } from './types/i18n-runtime-mode-options.type';
export type { MissingTranslation } from './types/missing-translation.type';
export type { I18nPlaceholder } from './types/i18n-placeholder.type';
export { MessageSyntaxError } from './models/message-syntax-error/message-syntax-error.model';
export type { MessageBranch } from './types/message-branch.type';
export type { MessageChoice } from './types/message-choice.type';
export type { MessageNode } from './types/message-node.type';
export type { TranslationProblem } from './types/translation-problem.type';
export type { XliffDocument } from './types/xliff-document.type';
export type { XliffOptions } from './types/xliff-options.type';
export type { XliffUnit } from './types/xliff-unit.type';
export { extractCodeMessages } from './utils/code-messages/code-messages.utils';
export { compileCatalog } from './utils/compiled-catalog/compiled-catalog.utils';
export { getI18nData } from './utils/i18n-data/i18n-data.utils';
export { nameMessages } from './utils/message-names/message-names.utils';
export { parseMessage } from './utils/message-parser/message-parser.utils';
export { checkTranslation } from './utils/translation/translation.utils';
export { fromXliff, toXliff } from './utils/xliff/xliff.utils';
export { extractMessages, findConflictingMessages } from './utils/message-extraction/message-extraction.utils';

// The module the compiler loads from `xaendar.compilerExtension`: its default export is the extension
export default i18nExtension;
