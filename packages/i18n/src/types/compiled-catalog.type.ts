import type { CompiledMessage } from './compiled-message.type';

/**
 * The translations of a locale as the browser reads them, by id of message, or by the name the build gives it, written by
 * `compileCatalog` of `@xaendar/i18n/compiler`. A message without translation has no entry: its own text is shown.
 *
 * The entry of an id is the text as a template renders it, its runs of whitespace a single space and none at its ends. A
 * translation those change has a second entry, its id followed by `=`, with the text exactly as the catalog writes it,
 * which `msg` reads.
 */
export type CompiledCatalog = Readonly<Record<string, CompiledMessage>>;
