/**
 * The custom properties a TypeScript file or a template names where a value is given to one: the property of a style
 * (`style.--accent`), a whole string (`setProperty('--accent', …)`), or the text of a declaration (`--accent: `). A string
 * asking for a value (`getPropertyValue('--accent')`) gives none.
 */
const NAMED = /style\.(--[\w\-\u0080-\uffff]+)|(?<!getPropertyValue\(\s*)(['"`])(--[\w\-\u0080-\uffff]+)\2|(?<![\w-])(--[\w\-\u0080-\uffff]+)\s*:/g;

/**
 * The beginning of a name a template literal makes (`--space-${step}`), but the ones it reads with `var()`. A name wholly made
 * (`--${name}`) is one only where a property is set: elsewhere it is an option of a command.
 */
const PREFIX = /(?<!var\(\s*)(?<![\w\-}])(--[\w\-\u0080-\uffff]+)\$\{|setProperty\(\s*`(--)\$\{/g;

/**
 * A custom property read by `var()` or by `getPropertyValue()`.
 */
const READ = /\b(?:var\(\s*|getPropertyValue\(\s*['"`])(--[\w\-\u0080-\uffff]+)/g;

/**
 * Reads the names of the custom properties a TypeScript file, a template or a page gives a value to, and the ones it reads.
 *
 * N.B. Deliberate: read from the text, not from the syntax tree. The files of a whole project are read, and a name found
 * where no value is given only spares a warning.
 *
 * @param text - The text of the file.
 * @returns The names it declares, the beginnings of the ones it makes, and the names it reads.
 */
export function readSourceVariables(text: string): { readonly names: readonly string[], readonly prefixes: readonly string[], readonly reads: readonly string[] } {
  // Most files name none
  return text.includes('--')
    ? {
      names: Array.from(text.matchAll(NAMED), ([, style, , quoted, declared]) => style ?? quoted ?? declared),
      prefixes: Array.from(text.matchAll(PREFIX), ([, prefix, any]) => prefix ?? any),
      reads: Array.from(text.matchAll(READ), ([, name]) => name)
    }
    : { names: [], prefixes: [], reads: [] };
}
