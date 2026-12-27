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
const USE = /\bvar\(\s*(--[\w\-\u0080-\uffff\\]+)\s*([,)])/gi;

/**
 * The start of a declaration of a custom property.
 */
const DECLARATION = /^\s*(--[\w\-\u0080-\uffff\\]*)(\0|\s*:)/;

/**
 * The same in Stylus, where the colon can be left out and an interpolation is a name in braces (`--space-{name}`).
 */
const STYLUS_DECLARATION = /^\s*(--[\w\-\u0080-\uffff\\]*)(\{|\s*:|\s)/;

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
const MADE_DECLARATION = /^\s*\0[\0\w\-\u0080-\uffff]*\s*:/;

/**
 * A string of a preprocessor beginning as a custom property. A key of a map (`('--ink': red)`) is a whole name, which a mixin
 * declares; any other can be only the beginning of one: a prefix given to a mixin, or what an interpolation goes on.
 */
const NAME_STRING = /(['"])(--[\w\-\u0080-\uffff]+)(?:\1(\s*:)?|[#@]\{|\$\()/g;

/**
 * Where a name comes from out of a string, up to its end: the value of a variable (`$prefix: --app-`, `name = --ink` in
 * Stylus), the list of a loop, what a function returns, and the arguments of a mixin (`@include set(--ink, red)`, and
 * `.set(--ink, red)`, `+set(--ink, red)` or `set(--ink, red)` alone at the start of a line).
 */
const NAME_SOURCE = /(?:[$@][\w-]+\s*:|=|@(?:each|include|mixin|return)\b|(?:^[^\S\n]*|[.#+])[\w-]+\()(?:[(,:]\s*|[^{};\n])*/gm;

/**
 * A name written there, whole or its beginning, but the ones read with `var()`, the keys of a map and the modifiers of a class.
 */
const NAME_WORD = /(?<!\bvar\(\s*)(?<![\w\-&\0])--(?:[\w\-\u0080-\uffff]+(?![\w\-\u0080-\uffff]|\s*:)|(?=\0))/g;

/**
 * A key of a map out of a string (`(--ink: red)`), which is a whole name.
 */
const NAME_KEY = /[(,]\s*(--[\w\-\u0080-\uffff]+)\s*:/g;

/**
 * Any custom property, made by a string: `'--' + $name` or `'--#{$name}'`. After a plus, or in an interpolation going on from
 * something, it is the modifier of a class (`$block + '--' + $modifier`).
 */
const ANY_NAME = /(?<!\+\s*|[\w&}-]#\{\s*)(['"])--(?:\1\s*\+|[#@]\{|\$\()/;

/**
 * The two dashes alone in a string, which are the beginning of a name (`$prefix: '--'`) or the separator of a class: neither the
 * content of an element nor what a selector looks for.
 */
const DASHES = /(?<!(?:[=+]|\bcontent\s*:)\s*|[\w&}-]#\{\s*)(['"])--\1/;

/**
 * The path of a stylesheet an at-rule loads, in quotes or in a `url()` without them.
 */
const PATH = /(?:url\(\s*)?["']([^"']+)["']|url\(\s*([^"'()\s]+)/;

/**
 * An at-rule loading a stylesheet, or a list of them, as the `@import` of Sass can.
 */
const IMPORT = new RegExp(`@(?:import|require|use|forward)\\s+(?:\\([^()]*\\)\\s*)?(?:${PATH.source})(?:(?:\\s*\\))?\\s*,\\s*(?:${PATH.source}))*`, 'g');

/**
 * Every path of an at-rule loading stylesheets.
 */
const PATHS = new RegExp(PATH, 'g');

/**
 * How many rules a statement keeps of the ones holding it, the outer ones: far beyond what a stylesheet nests, so that a
 * hostile one, whose statements would each copy thousands, does not exhaust the memory.
 */
const MAX_RULES = 64;

/**
 * A comment of a stylesheet, by its offsets.
 */
type Comment = { readonly start: number, readonly end: number };

/**
 * A statement of a stylesheet, by its offsets, without the comments after it, and the rules holding it.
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
  const prefixes = new Array<string>();
  const known = Array.from(code.matchAll(FUNCTION_RULE), ([, parameters]) => Array.from(parameters.matchAll(PARAMETER), ([, name]) => name)).flat();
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
    known.push(...made.known);
    prefixes.push(...made.prefixes);
  }

  return {
    declarations,
    registered,
    prefixes,
    known,
    uses: readUses(code, 0),
    imports: Array.from(text.matchAll(IMPORT), ([rule]) => Array.from(rule.matchAll(PATHS), ([, quoted, bare]) => quoted ?? bare)).flat()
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

  for (const [source] of code.matchAll(NAME_SOURCE)) {
    for (const [word] of source.matchAll(NAME_WORD)) {
      prefixes.push(word);
    }
  }

  return { known, prefixes };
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
  let code = '';
  let i = 0;
  const blank = (end: number, char = ' '): void => {
    code += char === ' ' ? text.slice(i, end).replace(/[^\n]/g, char) : char.repeat(end - i);
    i = end;
  };

  while (i < text.length) {
    const pair = text.slice(i, i + 2);
    if (pair === '/*' || (preprocessed && pair === '//')) {
      const close = pair === '/*' ? text.indexOf('*/', i + 2) + 2 : text.indexOf('\n', i) + 1;
      const end = close > (pair === '/*' ? 1 : 0) ? close : text.length;
      comments.push({ start: i, end });
      blank(end);
    } else if (preprocessed && /[#@]\{|\$\(/.test(pair)) {
      // An interpolation may hold a string with another one
      const end = pair === '$(' ? text.indexOf(')', i) + 1 : skipBlock(text, i + 1) + 1;
      blank(end || text.length, INTERPOLATION);
    } else if (pair[0] === '"' || pair[0] === '\'') {
      code += pair[0];
      i++;
      const end = /^(?:\\[^]|[^\\\n])*?(?=["'\n]|$)/.exec(text.slice(i))![0].length;
      blank(i + skipOtherQuotes(text, i, end, pair[0]));
      if (text[i] === pair[0]) {
        code += pair[0];
        i++;
      }
    } else if (/^url\(\s*[^\s"']/i.test(text.slice(i, i + 12))) {
      code += text.slice(i, i + 4);
      i += 4;
      const end = text.indexOf(')', i);
      blank(end < 0 ? text.length : end);
    } else {
      code += text[i];
      i++;
    }
  }

  return { code, comments };
}

/**
 * Finds the length of a string, past the quotes of the other kind it holds.
 *
 * @param text - The stylesheet.
 * @param start - The offset after the opening quote.
 * @param length - The length up to the first quote or line break.
 * @param quote - The opening quote.
 * @returns The length up to the closing quote, or to the end of the line or of the stylesheet.
 */
function skipOtherQuotes(text: string, start: number, length: number, quote: string): number {
  let end = start + length;
  while (end < text.length && text[end] !== quote && text[end] !== '\n') {
    end += text[end] === '\\' ? 2 : 1;
  }

  return Math.min(end, text.length) - start;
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
  const rules = new Array<string>();
  let deeper = 0;
  let start = 0;
  for (let i = 0; i <= code.length; i++) {
    const char = code[i];
    if (char === '{') {
      if (DECLARATION.test(code.slice(start, i))) {
        i = skipBlock(code, i);
      } else {
        if (rules.length < MAX_RULES) {
          rules.push(readRule(text, comments, start, i));
        } else {
          deeper++;
        }

        start = i + 1;
      }
    } else if (char === ';' || char === '}' || char === undefined) {
      const statement = code.slice(start, i).trimEnd();
      if (statement) {
        statements.push({ start, end: start + statement.length, rules: rules.slice() });
      }

      start = i + 1;
      if (char === '}' && deeper) {
        deeper--;
      } else if (char === '}') {
        rules.pop();
      }
    }
  }

  return statements;
}

/**
 * Splits a stylesheet of an indented syntax, as the ones of Sass, SugarSS and Stylus, into its lines, each with the lines
 * holding it. A line ending with a comma goes on in the next one, unless that declares a custom property.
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
  const parents = new Array<{ readonly indent: number, readonly rule: string }>();
  const lines = code.replace(OPEN_LINE, gap => gap.replaceAll('\n', ' '));
  let line = 0;
  let start = 0;
  for (const part of lines.split(separator)) {
    const end = start + part.length;
    const statement = part.trimStart();
    if (statement) {
      const indent = end - statement.length - line;
      while (parents.length && parents.at(-1)!.indent >= indent) {
        parents.pop();
      }

      statements.push({ start, end: start + part.trimEnd().length, rules: parents.map(({ rule }) => rule) });
      if (parents.length < MAX_RULES) {
        parents.push({ indent, rule: readRule(text, comments, start, end) });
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
  if (before && !text.slice(before.end, start).trim() && !text.slice(text.lastIndexOf('\n', before.start - 1) + 1, before.start).trim()) {
    comment = before;
  } else if (after && /^[ \t]*;?[ \t]*$/.test(text.slice(end, after.start))) {
    comment = after;
  }

  return comment && text.slice(comment.start, comment.end).replace(/^\/[*/]+|\*+\/\s*$/g, '').replace(/\s*\n\s*\**\s*/g, ' ').trim();
}
