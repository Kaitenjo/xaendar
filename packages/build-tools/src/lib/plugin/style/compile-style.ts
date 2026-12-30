import { AsyncLocalStorage } from 'node:async_hooks';
import { extname } from 'node:path';
import { preprocessCSS, type ResolvedConfig } from 'vite';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { StyleCompileResult } from '../../types/style-compile-result.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { KEPT_FEATURES } from './minify-css/minify-css.utils';

/**
 * The formats of the stylesheets of the components.
 */
const STYLESHEET = /\.(?:css|scss|sass|less)$/;

/**
 * The end of the name of a CSS module, whose classes Vite renames: a template names them as they are written.
 */
const CSS_MODULE = /\.module(?=\.\w+$)/;

/**
 * Tells what runs while the stylesheet of a component compiles from what compiles one of the pages (see {@link keepFeatures}).
 */
const componentStyle = new AsyncLocalStorage<true>();

/**
 * The configurations {@link keepFeatures} prepared.
 */
const preparedConfigs = new WeakSet<ResolvedConfig>();

/**
 * Compiles a style entry file into plain CSS as Vite compiles the stylesheets of the pages: Sass and Less, with the
 * packages the project installs and `css.preprocessorOptions`, the `@import`s, resolved from the packages and the aliases
 * too, then PostCSS with the configuration of the project. Returns every file path the owning component should watch: the
 * entry, and the ones it was built from.
 *
 * @param entryPath - Absolute path of the stylesheet.
 * @param host - Compiler host used to read the stylesheet.
 * @param config - The configuration of Vite.
 * @returns The CSS without comments, `undefined` if the stylesheet could not be read, and the files it was built from.
 * @throws If the extension of the stylesheet is not supported, its preprocessor is not installed, or it does not compile.
 */
export async function compileStyle(entryPath: string, host: NodeCompilerHost, config: ResolvedConfig): Promise<StyleCompileResult> {
  if (!STYLESHEET.test(entryPath)) {
    throw new Error(`Unsupported stylesheet extension "${extname(entryPath) || '(none)'}" for ${entryPath}.`);
  }

  const source = host.readFile(entryPath);
  if (source === undefined) {
    return { cssText: undefined, dependencyPaths: [entryPath] };
  }

  keepFeatures(config);
  const { code, deps } = await componentStyle.run(true, () => preprocessCSS(source, entryPath.replace(CSS_MODULE, ''), config));
  const dependencyPaths = new Set([entryPath]);
  // Always given: only the other fields of the result depend on the stylesheet
  for (const path of deps!) {
    dependencyPaths.add(toPosixPath(path));
  }

  return { cssText: stripCssComments(code).trim(), dependencyPaths: Array.from(dependencyPaths) };
}

/**
 * Makes Lightning CSS, when Vite compiles with it, leave as it is in the stylesheets of the components what it must not
 * rewrite there (see {@link KEPT_FEATURES}), the ones of the pages compiled with the options of the project.
 *
 * N.B. Deliberate: the options change with what reads them, in the configuration of the project itself, never in a copy.
 * Vite keeps by configuration the compiler of Sass it closes once the build ends: with a copy, the one of `sass-embedded`,
 * a process of its own, would stay open, and the build would never end.
 *
 * @param config - The configuration of Vite.
 */
function keepFeatures(config: ResolvedConfig): void {
  const { css } = config;
  if (css.transformer !== 'lightningcss' || preparedConfigs.has(config)) {
    return;
  }

  preparedConfigs.add(config);
  const { lightningcss } = css;
  const kept = { ...lightningcss, exclude: (lightningcss?.exclude ?? 0) | KEPT_FEATURES };
  Object.defineProperty(css, 'lightningcss', { enumerable: true, get: () => componentStyle.getStore() ? kept : lightningcss });
}

/**
 * A character of a name in CSS: a name going on before `url(` (`my-url(`) makes a function of it, not a URL.
 */
const NAME_CHAR = /[\w\-\u0080-\uffff]/;

/**
 * The line breaks of CSS, `\r\n`, `\r` and `\f`, which it reads as `\n` before anything else.
 */
const LINE_BREAK = /\r\n?|\f/g;

/**
 * The whitespace of CSS, which may precede the argument of a `url(`, once its line breaks read as `\n`.
 */
const WHITESPACE = ' \t\n';

/**
 * A hexadecimal digit, of an escape of CSS.
 */
const HEX_DIGIT = /[0-9a-f]/i;

/**
 * A character a token may end with, which the one after a comment would go on (`1px/**\/2px`, `a/**\/b`) or make
 * another token of (`.` or `+` before a number, `#` or `@` before a name, `/` before `*`, `<` or `!` before the rest of
 * `<!--`, the first character of a match operator, `~=`, or of `||`).
 */
const JOINS_BEFORE = /[\w\-\u0080-￿#@.+/<!~|^$*]/;

/**
 * A character a token may start with, which would go on the one before a comment (`a/**\/(` a function, `1/**\/%` a
 * percentage, an escape of a name, the `!` of `<!--`, the `>` of `-->`, the `=` of a match operator, the second `|` of
 * `||`).
 */
const JOINS_AFTER = /[\w\-\u0080-￿(%*\\!>=|]/;

/**
 * The start of a number written with a sign or without its integer part (`+5`, `.5`, `+.5`), which would go on the
 * number, the unit or the sign before a comment (`0/**\/.5`, `1e/**\/+5`, `-/**\/.5`).
 */
const NUMBER_START = /^\+?\.?\d/;

/**
 * An escape of a name: up to six hexadecimal digits with the whitespace ending them, or any other character.
 */
const ESCAPE = /\\(?:([0-9a-f]{1,6})[ \t\n]?|([^]))/gi;

/**
 * Removes the block comments (`/* ... *\/`) of a stylesheet, read as the tokenizer of CSS reads them, its line breaks
 * read as `\n`: a string (`content: "/*"`), up to its closing quote or the end of its line (an escape going on past it),
 * and an unquoted URL (`url(a/*b)`), up to its `)`, hold none. A comment never closed runs to the end of the
 * stylesheet. A comment separating two tokens a removal would join (`1px/**\/2px`) is kept empty, `/**\/`: the token
 * before it may end with an escape too, whatever its last character (`a\:/**\/b`, `a\31 /**\/b`), and a hexadecimal
 * escape would take the whitespace after the comment for its end (`\31/**\/ .b`).
 *
 * @param css - The stylesheet.
 * @returns The stylesheet without comments.
 */
function stripCssComments(css: string): string {
  css = css.replace(LINE_BREAK, '\n');
  let stripped = '';
  let kept = 0;
  // The offset after the last escape read, and whether the stylesheet stripped so far ends with an escape, and with a
  // hexadecimal one no whitespace ended
  let escapeEnd = -1;
  let escaped = false;
  let openEscape = false;
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (char === '"' || char === '\'') {
      i = skipString(css, i + 1, char);
    } else if (char === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      // Nothing between two comments: what the first one follows is what the second one follows
      if (i > kept) {
        stripped += css.slice(kept, i);
        escaped = escapeEnd === i;
        openEscape = escaped && HEX_DIGIT.test(css[i - 1]);
      }

      kept = end === -1 ? css.length : end + 2;
      const next = css[kept] ?? '';
      if (
        ((escaped || JOINS_BEFORE.test(stripped.at(-1) ?? '')) && (JOINS_AFTER.test(next) || NUMBER_START.test(css.slice(kept, kept + 3)))) ||
        (openEscape && next !== '' && WHITESPACE.includes(next))
      ) {
        stripped += '/**/';
        escaped = openEscape = false;
      }

      i = kept - 1;
    } else if (char === '<' && css.startsWith('!--', i + 1)) {
      // The `--` of a `<!--` is no start of a name: the name after it is read from its own start (`<!--url(`)
      i += 3;
    } else if (startsName(css, i)) {
      // A name, with its escapes, read whole: it is `url` whatever the escapes it is written with, and only as a whole
      // (`my-url(` and `a\:url(` are functions, `#url(` a hash and `@url(` an at-keyword followed by a parenthesis)
      let end = i;
      while (end < css.length && startsName(css, end)) {
        end = css[end] === '\\' ? escapeEnd = skipEscape(css, end + 1) : end + 1;
      }

      const isUrl = css[end] === '(' && css[i - 1] !== '#' && css[i - 1] !== '@' && readName(css.slice(i, end)).toLowerCase() === 'url';
      i = isUrl ? skipUrl(css, end + 1) : end - 1;
    }
  }

  return stripped + css.slice(kept);
}

/**
 * Tells whether a character of a stylesheet is part of a name: a character of a name, or the `\` of an escape, which a
 * line break after it makes a character of its own.
 *
 * @param css - The stylesheet, its line breaks read as `\n`.
 * @param index - The offset of the character.
 * @returns `true` when a name starts or goes on with the character.
 */
function startsName(css: string, index: number): boolean {
  return css[index] === '\\' ? css[index + 1] !== '\n' : NAME_CHAR.test(css[index]);
}

/**
 * Reads a name as the tokenizer of CSS does, its escapes replaced by the characters they stand for.
 *
 * @param name - The name as written.
 * @returns The name.
 */
function readName(name: string): string {
  return name.replace(ESCAPE, (_escape, hex: string | undefined, char: string) => {
    if (hex === undefined) {
      return char;
    }

    const code = parseInt(hex, 16);
    return code > 0x10ffff ? '�' : String.fromCodePoint(code);
  });
}

/**
 * Finds the end of a string.
 *
 * @param css - The stylesheet, its line breaks read as `\n`.
 * @param start - The offset after the opening quote.
 * @param quote - The opening quote.
 * @returns The offset of the closing quote, or of the line break ending a string never closed.
 */
function skipString(css: string, start: number, quote: string): number {
  let i = start;
  while (i < css.length && css[i] !== quote && css[i] !== '\n') {
    i = css[i] === '\\' ? skipEscape(css, i + 1) : i + 1;
  }

  return i;
}

/**
 * Finds the end of an escape: the character after the `\\`, a line break too, which goes on with the string, or up to
 * six hexadecimal digits and the whitespace after them, a line break too (`"\\2014\n…"`).
 *
 * @param css - The stylesheet, its line breaks read as `\n`.
 * @param start - The offset after the `\\`.
 * @returns The offset after the escape.
 */
function skipEscape(css: string, start: number): number {
  let i = start;
  while (i < start + 6 && HEX_DIGIT.test(css[i] ?? '')) {
    i++;
  }

  if (i === start) {
    return start + 1;
  }

  return i < css.length && WHITESPACE.includes(css[i]) ? i + 1 : i;
}

/**
 * Finds the end of the argument of a `url(`: an unquoted URL, up to its `)`, or a string, left to the caller.
 *
 * @param css - The stylesheet.
 * @param start - The offset after `url(`.
 * @returns The offset of the last character read, the caller going on after it.
 */
function skipUrl(css: string, start: number): number {
  let i = start;
  while (i < css.length && WHITESPACE.includes(css[i])) {
    i++;
  }

  if (css[i] === '"' || css[i] === '\'') {
    return i - 1;
  }

  while (i < css.length && css[i] !== ')') {
    i += css[i] === '\\' ? 2 : 1;
  }

  return i;
}
