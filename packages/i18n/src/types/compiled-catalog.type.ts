import type { CompiledMessage } from './compiled-message.type';

/**
 * The translations of a locale as the browser reads them, by id of message, or by the name the build gives it, written by
 * `compileCatalog` of `@xaendar/i18n/compiler`. A message without translation has no entry: its own text is shown.
 */
export type CompiledCatalog = Readonly<Record<string, CompiledMessage>>;
