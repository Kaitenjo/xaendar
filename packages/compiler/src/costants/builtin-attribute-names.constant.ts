/**
 * The names the parser reads in lower case at the start of an attribute, alone or as a prefix (`class`, `class.active`,
 * `attr.title`), and the attribute `is`: no extension reserves one of them.
 */
export const BUILTIN_ATTRIBUTE_NAMES: readonly string[] = ['class', 'style', 'part', 'attr', 'is'];
