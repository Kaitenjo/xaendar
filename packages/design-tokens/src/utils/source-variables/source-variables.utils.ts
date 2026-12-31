import type { FileVariables } from '../../types/file-variables.type';
import { STYLESHEET_EXTENSIONS } from '../project-files/project-files.utils';

/**
 * The custom properties a script or a template names where a value is given to one: the property of a style
 * (`style.--accent`, `style:--accent`), a whole string (`setProperty('--accent', …)`), or the text of a declaration
 * (`--accent: `). A string asking for a value (`getPropertyValue('--accent')`) gives none, and one another is added to is
 * the beginning of a name.
 */
const NAMED = /\bstyle[.:](--[\w\-\u0080-\uffff]+)|(?=["'`]--)(?<!getPropertyValue\(\s*)(['"`])(--[\w\-\u0080-\uffff]+)\2(?!\s*\+)|(?<![\w\-\u0080-\uffff])(--[\w\-\u0080-\uffff]+)[ \t\r\n\f]*:/g;

/**
 * The beginning of a name made by a template literal (`--space-${step}`) or by an addition (`'--space-' + step`), but the ones
 * read with `var()` or `getPropertyValue()`.
 */
const PREFIX = /(?=--)(?<!var\(\s*)(?<![\w\-}\u0080-\uffff])(--[\w\-\u0080-\uffff]+)\$\{|(?=["'`]--)(?<!getPropertyValue\(\s*)(['"`])(--[\w\-\u0080-\uffff]+)\2\s*\+/g;

/**
 * A name wholly made (`--${name}`, `'--' + name`), which is a custom property in a script calling `setProperty()`, and can be
 * an option of a command in any other. After a plus, the dashes are the ones of the modifier of a class.
 */
const MADE_NAME = /`--\$\{|(?=["'`]--)(?<!\+\s*)(?:'--'|"--"|`--`)\s*\+/;

/**
 * The same where it is a custom property in any script: the computed key of an object (`{ [`--${name}`]: value }`), the one a
 * value is assigned to, the first of a pair given to `Object.fromEntries()`, and the text of a declaration (`--${name}: `).
 */
const MADE_PROPERTY = new RegExp([
  `(?=\\[)(?<=[{,]\\s*)\\[\\s*(?:${MADE_NAME.source})[^\\]\\n]{0,200}\\]\\s*:`,
  `\\[\\s*(?:${MADE_NAME.source})[^\\]\\n]{0,200}\\]\\s*=(?!=)`,
  `\\bfromEntries\\([^;]{0,300}?\\[\\s*(?:${MADE_NAME.source})`,
  /(?<![\w\-}])--(?:\$\{[^{}\n]{0,200}\}|['"]\s*\+[^'"\n]{0,200}\+\s*['"])[\w-]*\s*:/.source
].join('|'));

/**
 * A custom property read by `var()` or by `getPropertyValue()`.
 */
const READ = /\b(?:var\(\s*|getPropertyValue\(\s*['"`])(--[\w\-\u0080-\uffff]+)/g;

/**
 * A custom property a component documents (`@cssprop --card-gap - The space…`), which who uses it declares.
 */
const DOCUMENTED = /@css(?:prop|property)\s+(?:\{[^{}]*\}\s*)?\[?(--[\w\-\u0080-\uffff]+)/g;

/**
 * A path a script loads, takes something from, a component names, or a page links, with the `import` of the first.
 */
const IMPORT = /(?:(\bimport(?:\s+|\(\s*))|\bfrom\s+|\bstyleUrls?\s*:\s*(?:\[\s*)?|\bhref=)["'`]([^"'`\n]+)["'`]/g;

/**
 * The path of a stylesheet, with or without a query.
 */
const STYLESHEET_PATH = new RegExp(`[^]\\.(?:${STYLESHEET_EXTENSIONS})(?:\\?[^]*)?$`);

/**
 * The path of a package: a script importing it only to load it may load a stylesheet (`import 'swiper/css'`).
 */
const PACKAGE_PATH = /^(?:@[\w.-]+\/)?[\w-][^:${]*$/;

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
export function readSourceVariables(text: string): Pick<FileVariables, 'named' | 'prefixes' | 'known' | 'reads' | 'imports'> {
  const imports = Array.from(text.matchAll(IMPORT)).flatMap(([, loads, path]) => STYLESHEET_PATH.test(path) || (loads && PACKAGE_PATH.test(path)) ? path : []);
  // Most files name no custom property
  if (!text.includes('--')) {
    return { named: [], prefixes: [], known: [], reads: [], imports };
  }

  return {
    named: Array.from(text.matchAll(NAMED), ({ 0: written, 1: style, 3: quoted, 4: declared, index }) => {
      const name = style ?? quoted ?? declared;
      const start = index + written.indexOf(name);
      return { name, span: { start, end: start + name.length } };
    }),
    prefixes: Array.from(text.matchAll(PREFIX), ([, literal, , added]) => literal ?? added).concat((text.includes('setProperty(') && MADE_NAME.test(text)) || MADE_PROPERTY.test(text) ? '--' : []),
    known: Array.from(text.matchAll(DOCUMENTED), ([, name]) => name),
    reads: Array.from(text.matchAll(READ), ([, name]) => name),
    imports
  };
}
