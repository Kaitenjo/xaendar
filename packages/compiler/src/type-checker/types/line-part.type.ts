import type { MappedPart } from './mapped-part.type.js';

/**
 * A fragment of a line: a static string, or a text mapped onto the template.
 */
export type LinePart = string | MappedPart;
