import type { FileVariables } from '../../types/file-variables.type';
import { STYLESHEET_EXTENSIONS } from '../project-files/project-files.utils';

/**
 * The custom properties a script or a template names where a value is given to one: the property of a style
 * (`style.--accent`, `style:--accent`), a whole string (`setProperty('--accent', …)`), or the text of a declaration
 * (`--accent: `). A string asking for a value (`getPropertyValue('--accent')`) gives none.
 */
const NAMED = /\bstyle[.:](--[\w\-\u0080-\uffff]+)|(?<!getPropertyValue\(\s*)(['"`])(--[\w\-\u0080-\uffff]+)\2|(?<![\w-])(--[\w\-\u0080-\uffff]+)\s*:/g;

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
 * A custom property a component documents (`@cssprop --card-gap - The space…`), which who uses it declares.
 */
const DOCUMENTED = /@css(?:prop|property)\s+(?:\{[^}]*\}\s*)?\[?(--[\w\-\u0080-\uffff]+)/g;

/**
 * A stylesheet a script imports, a component names, or a page links; or what a script imports from a package only to load it,
 * which may be one (`import 'swiper/css'`).
 */
const IMPORT = new RegExp(`(?:\\bimport\\s+(?:[^'"\`;]*?\\sfrom\\s+)?|\\bimport\\(\\s*|\\bstyleUrls?\\s*:\\s*\\[?\\s*|\\bhref=)["'\`]([^"'\`]+\\.(?:${STYLESHEET_EXTENSIONS})(?:\\?[^"'\`]*)?)["'\`]|\\bimport(?:\\s+|\\(\\s*)["'\`]((?:@[\\w.-]+\\/)?[\\w-][^"'\`:\${]*)["'\`]`, 'g');

/**
 * Reads the custom properties a script or a template gives a value to and asks for, whichever framework it is written for.
 *
 * N.B. Deliberate: read from the text, not from the syntax tree. The files of a whole project are read, of any framework,
 * and a name found where no value is given only spares a warning.
 *
 * @param text - The text of the file.
 * @returns The names it gives a value to, the beginnings of the ones it makes, the names it documents and asks for, and the
 *   stylesheets it imports, with what may be one.
 */
export function readSourceVariables(text: string): Pick<FileVariables, 'named' | 'prefixes' | 'documented' | 'reads' | 'imports'> {
  const imports = Array.from(text.matchAll(IMPORT), ([, stylesheet, loaded]) => stylesheet ?? loaded);
  // Most files name no custom property
  if (!text.includes('--')) {
    return { named: [], prefixes: [], documented: [], reads: [], imports };
  }

  return {
    named: Array.from(text.matchAll(NAMED), ({ 0: written, 1: style, 3: quoted, 4: declared, index }) => {
      const name = style ?? quoted ?? declared;
      const start = index + written.indexOf(name);
      return { name, span: { start, end: start + name.length } };
    }),
    prefixes: Array.from(text.matchAll(PREFIX), ([, prefix, any]) => prefix ?? any),
    documented: Array.from(text.matchAll(DOCUMENTED), ([, name]) => name),
    reads: Array.from(text.matchAll(READ), ([, name]) => name),
    imports
  };
}
