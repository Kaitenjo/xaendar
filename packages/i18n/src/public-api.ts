// The module of the languages the plugin writes for the application: a script declares it, which no import reaches
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./virtual.d.ts" />
export type { CompiledCatalog } from './types/compiled-catalog.type';
export type { CompiledMessage } from './types/compiled-message.type';
export type { CompiledPart } from './types/compiled-part.type';
export type { FormatOptions } from './types/format-options.type';
export type { I18nCatalogs } from './types/i18n-catalogs.type';
export type { MessagePart } from './types/message-part.type';
export type { MessageValues } from './types/message-values.type';
export type { MsgOptions } from './types/msg-options.type';
export type { PluralForms } from './types/plural-forms.type';
export type { StartI18nOptions } from './types/start-i18n-options.type';
export { formatCurrency } from './utils/format-currency/format-currency.utils';
export { formatDate } from './utils/format-date/format-date.utils';
export { formatList } from './utils/format-list/format-list.utils';
export { formatNumber } from './utils/format-number/format-number.utils';
export { formatPercent } from './utils/format-percent/format-percent.utils';
export { formatRelativeDate } from './utils/format-relative-date/format-relative-date.utils';
export { formatRelativeTime } from './utils/format-relative-time/format-relative-time.utils';
export { locale, setLocale } from './utils/locale/locale.utils';
export { _choiceParts, _contentParts, _messageParts, _partText } from './utils/message-parts/message-parts.utils';
export { _messageText } from './utils/message-text/message-text.utils';
export { msg } from './utils/msg/msg.utils';
export { msgPlural } from './utils/msg-plural/msg-plural.utils';
export { pluralCategory } from './utils/plural-category/plural-category.utils';
export { startI18n } from './utils/start-i18n/start-i18n.utils';
export { _translateChoice } from './utils/translate-choice/translate-choice.utils';
export { _translate } from './utils/translate/translate.utils';
