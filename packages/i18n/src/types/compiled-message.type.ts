import type { CompiledPart } from './compiled-part.type';

/**
 * A message as the browser reads it, compiled from the format of the catalogs by `compileCatalog` of
 * `@xaendar/i18n/compiler`: its text when it is only that, its escapes read, else the list of its parts, in the order they
 * are written.
 *
 * It is plain JSON, so that a catalog is a module or a file of its own. `Ciao` is `"Ciao"`, `Ciao, {name}!` is
 * `["Ciao, ",["name"],"!"]`, `Apri <1>il file</1>` is `["Apri ",[1,"il file"]]`.
 */
export type CompiledMessage = string | readonly CompiledPart[];
