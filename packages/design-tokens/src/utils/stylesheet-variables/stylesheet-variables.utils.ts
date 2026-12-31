import { extname } from 'node:path';
import type { CssVariableDeclaration } from '../../types/css-variable-declaration.type';
import type { CssVariableUse } from '../../types/css-variable-use.type';
import type { StylesheetVariables } from '../../types/stylesheet-variables.type';

/**
 * What an interpolation of Sass (`#{$name}`), Less (`@{name}`) or PostCSS (`$(name)`) is read as: a character no stylesheet
 * holds.
 */
const INTERPOLATION = '\0';

/**
 * A custom property read by `var()`, its name and what follows it.
 */
const USE = /\bvar\(\s*(--[\w\-\u0080-\uffff\\]+)[ \t\r\n\f]*([,)])/gi;

/**
 * The start of a declaration of a custom property.
 */
const DECLARATION = /^\s*(--[\w\-\u0080-\uffff\\]*)(\0|[ \t\r\n\f]*:)/;

/**
 * The same in Stylus, where the colon can be left out and an interpolation is a name in braces (`--space-{name}`).
 */
const STYLUS_DECLARATION = /^\s*(--[\w\-\u0080-\uffff\\]*)(\{|[ \t\r\n\f]*:|\s)/;

/**
 * The end of a line of an indented syntax going on in the next one: a comma, and no custom property declared after it.
 */
const OPEN_LINE = /,[^\S\n]*\n\s*(?!--|\s)/g;

/**
 * An `@property` rule, its name.
 */
const PROPERTY_RULE = /^@property\s+(--[\w\-\u0080-\uffff\\]+)$/i;

/**
 * A `@function` rule of CSS, its parameters. The ones of Sass have a name without dashes.
 */
const FUNCTION_RULE = /@function\s+--[^\s(){}]*\(([^{}]*)/gi;

/**
 * A parameter of a `@function` rule, its name: what follows the parenthesis or a comma, not what a default value reads.
 */
const PARAMETER = /(?:^|,)\s*(--[\w\-\u0080-\uffff\\]+)/g;

/**
 * The rule holding the body of a `@function` rule of CSS, whose declarations are variables only it reads.
 */
const FUNCTION_BODY = /^@function\s+--/i;

/**
 * A declaration whose name begins with an interpolation (`#{$name}: red`).
 */
const MADE_DECLARATION = /^\s*\0[\0\w\-\u0080-\uffff]*[ \t\r\n\f]*:/;

/**
 * A string of a preprocessor beginning as a custom property. A key of a map (`('--ink': red)`) is a whole name, which a mixin
 * declares; any other can be only the beginning of one: a prefix given to a mixin, or what an interpolation goes on.
 */
const NAME_STRING = /(['"])(--[\w\-\u0080-\uffff]+)(?:\1(\s*:)?|[#@]\{|\$\()/g;

/**
 * The beginning of where a name comes from out of a string, whose end {@link findSourceEnd} finds: the value of a variable
 * (`$prefix: --app-`, `name = --ink` in Stylus), the list of a loop, what a function returns, and the arguments of a mixin
 * (`@include set(--ink, red)`, and `.set(--ink, red)`, `+set(--ink, red)` or `set(--ink, red)` alone at the start of a line).
 */
const NAME_SOURCE = /(?:[$@][\w-]+\s*:|=|@(?:each|include|mixin|return)\b|(?:^[ \t]*|[.#+])[\w-]+\()/gm;

/**
 * A name written there, whole or its beginning, but the ones read with `var()`, the keys of a map and the modifiers of a class.
 */
const NAME_WORD = /(?=--)(?<!\bvar\(\s*)(?<![\w\-&\0\u0080-\uffff])--(?:[\w\-\u0080-\uffff]+(?![\w\-\u0080-\uffff]|[ \t\r\n\f]*:)|(?=\0))/g;

/**
 * A key of a map out of a string (`(--ink: red)`), which is a whole name.
 */
const NAME_KEY = /[(,]\s*(--[\w\-\u0080-\uffff]+)[ \t\r\n\f]*:/g;

/**
 * Any custom property, made by a string: `'--' + $name` or `'--#{$name}'`. After a plus, or in an interpolation going on from
 * something, it is the modifier of a class (`$block + '--' + $modifier`).
 */
const ANY_NAME = /(?=["']--)(?<!\+\s*|[\w&}-]#\{\s*)(['"])--(?:\1\s*\+|[#@]\{|\$\()/;

/**
 * The two dashes alone in a string, which are the beginning of a name (`$prefix: '--'`) or the separator of a class: neither the
 * content of an element nor what a selector looks for.
 */
const DASHES = /(?=["']--)(?<!(?:[=+]|\bcontent\s*:)\s*|[\w&}-]#\{\s*)(['"])--\1/;

/**
 * The path of a stylesheet an at-rule loads, in quotes or in a `url()` without them.
 */
const PATH = /(?:url\(\s*)?["']([^"']+)["']|url\(\s*([^"'()\s]+)/;

/**
 * An at-rule loading a stylesheet, or a list of them, as the `@import` of Sass can.
 */
const IMPORT = new RegExp(`@(?:import|require|use|forward)\\s+(?:\\([^()]*\\)\\s*)?(?:${PATH.source})(?:(?:\\s*\\))?\\s*,\\s*(?:${PATH.source})){0,1000}`, 'g');

/**
 * Every path of an at-rule loading stylesheets.
 */
const PATHS = new RegExp(PATH, 'g');

/**
 * An `@import` of the indented syntax of Sass whose paths have no quotes (`@import theme, base/colors`).
 */
const BARE_IMPORT = /^[ \t]*@import[ \t]+([^\s"'(\0][^"'(\n\0]*)$/gm;

/**
 * What a stylesheet holds that is no code, its beginning: a comment, a string, an unquoted URL. An escaped quote is a character of
 * a name (`.content-\[\"a\"\]`).
 */
const MASKED = /\/\*|(?<!\\)["']|url\((?=\s*[^\s"'])/gi;

/**
 * The same in the other languages, which have comments of a line and interpolations too. The slashes of an unquoted URL
 * (`--api: http://a.it`) begin no comment, as Sass and Less read them.
 */
const PREPROCESSED_MASKED = new RegExp(`${MASKED.source}|(?<!:)//|[#@]\\{|\\$\\(`, 'gi');

/**
 * The name of a custom property whose value is written in the lines after it, which SugarSS accepts.
 */
const VALUE_BELOW = /^--[\w\-\u0080-\uffff\\]+[ \t\r\n\f]*:$/;

/**
 * How many rules a statement keeps of the ones holding it, the outer ones: far beyond what a stylesheet nests, so that a
 * hostile one, whose rules would each hold thousands, does not exhaust the memory.
 */
const MAX_RULES = 64;

/**
 * A comment of a stylesheet, by its offsets.
 */
type Comment = { readonly start: number, readonly end: number };

/**
 * A statement of a stylesheet, by its offsets, without the comments after it, and the rules holding it, which are one array for
 * all the statements of a block.
 */
type Statement = { readonly start: number, readonly end: number, readonly rules: readonly string[] };

/**
 * Reads the custom properties of a stylesheet, as it is written: nothing is compiled, so the names keep their place, and a
 * name made with an interpolation is known by its beginning. An `@property` giving an initial value declares its custom
 * property, being the rule which holds that value. The declarations of Stylus are given without their rules: a
 * selector can go on in the next line without a comma, and a mixin is called as one is written.
 *
 * @param text - The stylesheet.
 * @param path - Its path, whose extension tells its language.
 * @returns What it declares, registers, reads and imports.
 */
export function readStylesheetVariables(text: string, path: string): StylesheetVariables {
  const extension = extname(path);
  const { code, comments } = maskStylesheet(text, extension !== '.css');
  const declarations = new Array<CssVariableDeclaration>();
  const registered = new Map<string, { syntax: string, inherits: boolean }>();
  const initials = new Map<string, Statement & { readonly value: string }>();
  let prefixes = new Array<string>();
  let known = Array.from(code.matchAll(FUNCTION_RULE), ([, parameters]) => Array.from(parameters.matchAll(PARAMETER), ([, name]) => name)).flat();
  let makesNames = false;
  const stylus = extension.startsWith('.styl');
  const statements = stylus ? splitLines(code, text, comments, /[\n;{}]/) : ['.sass', '.sss'].includes(extension) ? splitLines(code, text, comments, '\n') : splitStatements(code, text, comments);
  for (let i = 0; i < statements.length; i++) {
    const { start, end, rules } = statements[i];
    const property = PROPERTY_RULE.exec(rules.at(-1) ?? '')?.[1];
    if (property) {
      const [written, descriptor] = /^\s*([\w-]+)\s*:/.exec(code.slice(start, end)) ?? [''];
      const value = text.slice(start + written.length, end).trim();
      const registration = registered.get(property) ?? { syntax: '*', inherits: true };
      registered.set(property, registration);
      if (descriptor === 'syntax') {
        registration.syntax = value.slice(1, -1);
      } else if (descriptor === 'inherits') {
        registration.inherits = value !== 'false';
      } else if (descriptor === 'initial-value') {
        initials.set(property, { ...statements[i], value });
      }

      continue;
    }

    const match = (stylus ? STYLUS_DECLARATION : DECLARATION).exec(code.slice(start, end + 1));
    if (!match) {
      makesNames ||= MADE_DECLARATION.test(code.slice(start, end + 1));
      continue;
    }

    const [written, name, separator] = match;
    if (separator === INTERPOLATION || separator === '{') {
      prefixes.push(name);
      continue;
    }

    if (rules.some(rule => FUNCTION_BODY.test(rule))) {
      known.push(name);
      continue;
    }

    const nameStart = start + written.indexOf(name);
    const description = findDescription(text, comments, nameStart, end);
    declarations.push({
      name,
      span: { start: nameStart, end: nameStart + name.length },
      value: text.slice(start + written.length, end).trim(),
      rules: stylus ? [] : rules,
      ...(description && { description })
    });
  }

  for (const [name, { start, end, rules, value }] of initials) {
    const nameStart = code.lastIndexOf(name, start);
    const description = findDescription(text, comments, code.lastIndexOf('@', nameStart), end);
    declarations.push({ name, span: { start: nameStart, end: nameStart + name.length }, value, rules, ...(description && { description }) });
  }

  if (initials.size) {
    declarations.sort((a, b) => a.span.start - b.span.start);
  }

  if (extension !== '.css') {
    const made = readMadeNames(removeComments(text, comments, 0, text.length), code, makesNames);
    known = known.concat(made.known);
    prefixes = prefixes.concat(made.prefixes);
  }

  const imports = Array.from(text.matchAll(IMPORT), ([rule]) => Array.from(rule.matchAll(PATHS), ([, quoted, bare]) => quoted ?? bare)).flat();
  return {
    declarations,
    registered,
    prefixes,
    known,
    uses: readUses(code, 0),
    imports: extension === '.sass' ? imports.concat(Array.from(code.matchAll(BARE_IMPORT), ([, paths]) => paths.split(',').map(path => path.trim())).flat().filter(Boolean)) : imports
  };
}

/**
 * Reads the custom properties a piece of code reads with `var()`.
 *
 * @param code - The code.
 * @param offset - The offset of the code in its file, which the spans start from.
 * @returns The custom properties read, in order.
 */
export function readUses(code: string, offset: number): CssVariableUse[] {
  return Array.from(code.matchAll(USE), ({ 0: written, 1: name, 2: next, index }) => {
    const start = offset + index + written.indexOf('--');
    return { name, span: { start, end: start + name.length }, fallback: next === ',' };
  });
}

/**
 * Reads the names a stylesheet of a preprocessor can declare wholly made by an interpolation (`#{$name}: red`), of which the
 * declaration says nothing: they are written where they come from, often in another file than the mixin declaring them.
 *
 * @param text - The stylesheet, without its comments.
 * @param code - The stylesheet, masked.
 * @param makesNames - Whether it holds such a declaration: two dashes alone are the beginning of any name only there, since
 *   elsewhere they are most often the ones of the modifiers of BEM.
 * @returns The whole names, and the beginnings of the others.
 */
function readMadeNames(text: string, code: string, makesNames: boolean): Pick<StylesheetVariables, 'known' | 'prefixes'> {
  const known = new Array<string>();
  const prefixes = ANY_NAME.test(text) || (makesNames && DASHES.test(text)) ? ['--'] : [];
  for (const [, , name, key] of text.matchAll(NAME_STRING)) {
    (key ? known : prefixes).push(name);
  }

  for (const [, key] of code.matchAll(NAME_KEY)) {
    known.push(key);
  }

  let end = 0;
  for (const { 0: beginning, index } of code.matchAll(NAME_SOURCE)) {
    if (index >= end) {
      end = findSourceEnd(code, index + beginning.length);
      for (const [word] of code.slice(index, end).matchAll(NAME_WORD)) {
        prefixes.push(word);
      }
    }
  }

  return { known, prefixes };
}

/**
 * Finds the end of where a name comes from: the end of the statement, or of the line unless a parenthesis, a comma or a colon
 * goes on in the next one.
 *
 * @param code - The stylesheet, masked.
 * @param start - The offset after its beginning.
 * @returns The offset of its end.
 */
function findSourceEnd(code: string, start: number): number {
  let end = start;
  let last = code[start - 1];
  while (end < code.length && !/[{};]/.test(code[end]) && (code[end] !== '\n' || /[(,:]/.test(last))) {
    last = /\s/.test(code[end]) ? last : code[end];
    end++;
  }

  return end;
}

/**
 * Blanks what a stylesheet holds that is no code, keeping the offsets of the rest: the comments, the texts of the strings,
 * the unquoted URLs, and the interpolations, each character of which becomes {@link INTERPOLATION}.
 *
 * @param text - The stylesheet.
 * @param preprocessed - Whether it is written in another language than CSS, or for the plugins of PostCSS: it may have
 *   interpolations and comments of a line.
 * @returns The code, as long as the stylesheet, and its comments.
 */
function maskStylesheet(text: string, preprocessed: boolean): { readonly code: string, readonly comments: readonly Comment[] } {
  const comments = new Array<Comment>();
  const pieces = new Array<string>();
  const masked = new RegExp(preprocessed ? PREPROCESSED_MASKED : MASKED);
  let i = 0;
  for (let found = masked.exec(text); found; found = masked.exec(text)) {
    const { 0: opening, index } = found;
    // The quotes and the `url(` stay in the code
    const start = /^["'u]/i.test(opening) ? index + opening.length : index;
    let end: number;
    let blank = ' ';
    if (opening === '/*' || opening === '//') {
      end = opening === '/*' ? findEnd(text, '*/', index + 2) : findEnd(text, '\n', index);
      comments.push({ start, end });
    } else if (opening === '"' || opening === '\'') {
      end = findStringEnd(text, start, opening);
    } else if (start > index) {
      end = text.indexOf(')', start);
    } else {
      // An interpolation may hold a string with another one
      end = opening === '$(' ? findEnd(text, ')', index) : skipBlock(text, index + 1) + 1;
      blank = INTERPOLATION;
    }

    end = end < 0 ? text.length : end;
    pieces.push(text.slice(i, start), blank === ' ' ? text.slice(start, end).replace(/[^\n]+/g, run => blank.repeat(run.length)) : blank.repeat(end - start));
    // The closing quote opens no string
    i = text[end] === opening ? end + 1 : end;
    pieces.push(text.slice(end, i));
    masked.lastIndex = i;
  }

  return { code: pieces.concat(text.slice(i)).join(''), comments };
}

/**
 * Finds the end of what a text closes.
 *
 * @param text - The stylesheet.
 * @param closing - The text closing it.
 * @param start - The offset it is looked for from.
 * @returns The offset after the closing text, or of the end of the stylesheet.
 */
function findEnd(text: string, closing: string, start: number): number {
  const index = text.indexOf(closing, start);
  return index < 0 ? text.length : index + closing.length;
}

/**
 * Finds the end of a string, past the escaped characters and the quotes of the other kind it holds.
 *
 * @param text - The stylesheet.
 * @param start - The offset after the opening quote.
 * @param quote - The opening quote.
 * @returns The offset of the closing quote, or of the end of the line or of the stylesheet.
 */
function findStringEnd(text: string, start: number, quote: string): number {
  let end = start;
  while (end < text.length && text[end] !== quote && text[end] !== '\n') {
    end += text[end] === '\\' ? 2 : 1;
  }

  return Math.min(end, text.length);
}

/**
 * Splits a stylesheet into its declarations and the statements that are no rule, each with the rules holding it. The braces
 * in the value of a custom property (`--config: { a: b }`) belong to it.
 *
 * @param code - The stylesheet, masked.
 * @param text - The stylesheet, which the rules are read from.
 * @param comments - Its comments.
 * @returns The statements, in order.
 */
function splitStatements(code: string, text: string, comments: readonly Comment[]): Statement[] {
  const statements = new Array<Statement>();
  // The rules holding what is being read, last, after the ones of the blocks around it
  const blocks: string[][] = [[]];
  let deeper = 0;
  let start = 0;
  // Whether what is being read is known to declare a custom property, whose value has braces
  let declares = false;
  for (let i = 0; i <= code.length; i++) {
    const char = code[i];
    if (char === '{') {
      declares ||= DECLARATION.test(code.slice(start, i));
      if (declares) {
        i = skipBlock(code, i);
      } else {
        const rules = blocks.at(-1)!;
        if (rules.length < MAX_RULES) {
          blocks.push([...rules, readRule(text, comments, start, i)]);
        } else {
          deeper++;
        }

        start = i + 1;
      }
    } else if (char === ';' || char === '}' || char === undefined) {
      const statement = code.slice(start, i).trimEnd();
      if (statement) {
        statements.push({ start, end: start + statement.length, rules: blocks.at(-1)! });
      }

      start = i + 1;
      declares = false;
      if (char === '}' && deeper) {
        deeper--;
      } else if (char === '}' && blocks.length > 1) {
        blocks.pop();
      }
    }
  }

  return statements;
}

/**
 * Splits a stylesheet of an indented syntax, as the ones of Sass, SugarSS and Stylus, into its lines, each with the lines
 * holding it. A line ending with a comma goes on in the next one, unless that declares a custom property, and a value can be
 * written wholly in the lines after its name, deeper than it.
 *
 * @param code - The stylesheet, masked.
 * @param text - The stylesheet.
 * @param comments - Its comments.
 * @param separator - What ends a statement, one character: a line break, and in Stylus the braces and the semicolon too,
 *   which it accepts.
 * @returns The statements, in order.
 */
function splitLines(code: string, text: string, comments: readonly Comment[], separator: string | RegExp): Statement[] {
  const statements = new Array<Statement>();
  const parents = new Array<{ readonly indent: number, readonly rules: readonly string[] }>();
  const lines = code.replace(OPEN_LINE, gap => gap.replaceAll('\n', ' '));
  let line = 0;
  let start = 0;
  // The indentation of a name whose value is in the lines after it
  let valueBelow = Infinity;
  for (const part of lines.split(separator)) {
    const end = start + part.length;
    const statement = part.trimStart();
    if (statement) {
      const indent = end - statement.length - line;
      const statementEnd = start + part.trimEnd().length;
      if (indent > valueBelow) {
        statements.push({ ...statements.pop()!, end: statementEnd });
        start = end + 1;
        line = start;
        continue;
      }

      valueBelow = separator === '\n' && VALUE_BELOW.test(statement.trimEnd()) ? indent : Infinity;
      while (parents.length && parents.at(-1)!.indent >= indent) {
        parents.pop();
      }

      const rules = parents.at(-1)?.rules ?? [];
      statements.push({ start, end: statementEnd, rules });
      if (parents.length < MAX_RULES) {
        parents.push({ indent, rules: [...rules, readRule(text, comments, start, end)] });
      }
    }

    start = end + 1;
    if (lines[end] === '\n') {
      line = start;
    }
  }

  return statements;
}

/**
 * Reads the selector or the at-rule opening a block, without its comments: `:root /* light *\/` is no theme.
 *
 * @param text - The stylesheet.
 * @param comments - Its comments.
 * @param start - The offset it starts from.
 * @param end - The offset of its end.
 * @returns The rule, its whitespace made single spaces.
 */
function readRule(text: string, comments: readonly Comment[], start: number, end: number): string {
  return removeComments(text, comments, start, end).trim().replace(/\s+/g, ' ');
}

/**
 * Leaves the comments out of a piece of a stylesheet.
 *
 * @param text - The stylesheet.
 * @param comments - Its comments.
 * @param start - The offset the piece starts from.
 * @param end - The offset of its end.
 * @returns The piece without them.
 */
function removeComments(text: string, comments: readonly Comment[], start: number, end: number): string {
  let kept = '';
  let from = start;
  for (let i = firstCommentFrom(comments, start); i < comments.length && comments[i].start < end; i++) {
    kept += text.slice(from, comments[i].start);
    from = comments[i].end;
  }

  return kept + text.slice(from, end);
}

/**
 * Finds the end of a block.
 *
 * @param code - The stylesheet, masked.
 * @param start - The offset of its opening brace.
 * @returns The offset of the closing one, or of the last character of the stylesheet.
 */
function skipBlock(code: string, start: number): number {
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    if (code[i] === '{') {
      depth++;
    } else if (code[i] === '}' && !--depth) {
      return i;
    }
  }

  return code.length - 1;
}

/**
 * Finds the first comment starting from an offset, by halves: a stylesheet describing thousands of custom properties is
 * read in a time growing with its size.
 *
 * @param comments - The comments, in order.
 * @param offset - The offset.
 * @returns The index of the comment, the number of comments when none starts from there.
 */
function firstCommentFrom(comments: readonly Comment[], offset: number): number {
  let low = 0;
  let high = comments.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (comments[middle].start < offset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

/**
 * Finds the comment describing a declaration: the one right before it, on a line of its own, else the one after it on its
 * line.
 *
 * @param text - The stylesheet.
 * @param comments - Its comments.
 * @param start - The offset of the name declared.
 * @param end - The offset of the end of the declaration.
 * @returns What the comment says, on one line, `undefined` without one.
 */
function findDescription(text: string, comments: readonly Comment[], start: number, end: number): string | undefined {
  const before = comments[firstCommentFrom(comments, start) - 1] as Comment | undefined;
  const after = comments[firstCommentFrom(comments, end)] as Comment | undefined;
  let comment: Comment | undefined;
  if (before && skipSpacesBefore(text, start) <= before.end && isLineStart(text, before.start)) {
    comment = before;
  } else if (after && /^[ \t]*(?:;[ \t]*)?$/.test(text.slice(end, after.start))) {
    comment = after;
  }

  const lines = comment && text.slice(comment.start, comment.end).replace(/^\/[*/]+|(?<!\*)\*+\/$/g, '').split('\n').map(line => line.trim().replace(/^\*+\s*/, ''));
  return lines?.filter(Boolean).join(' ');
}

/**
 * Finds where the spaces before an offset start: only them are read, however long what comes before is.
 *
 * @param text - The stylesheet.
 * @param offset - The offset.
 * @returns The offset of the first of them, the same one when there are none.
 */
function skipSpacesBefore(text: string, offset: number): number {
  let start = offset;
  while (start && /\s/.test(text[start - 1])) {
    start--;
  }

  return start;
}

/**
 * Tells whether only spaces come before an offset on its line.
 *
 * @param text - The stylesheet.
 * @param offset - The offset.
 * @returns `true` when they do.
 */
function isLineStart(text: string, offset: number): boolean {
  const start = skipSpacesBefore(text, offset);
  return !start || text.slice(start, offset).includes('\n');
}
