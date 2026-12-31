/**
 * The units a style binding can follow its property with (`style.width.px`, `@HostAttribute('style.width.px')`): the
 * lengths, the angles, the times, the frequencies, the resolutions and the flex fraction of CSS, and `%`.
 */
export const CSS_UNITS: ReadonlySet<string> = new Set([
  '%',
  'cap', 'ch', 'em', 'ex', 'ic', 'lh', 'rcap', 'rch', 'rem', 'rex', 'ric', 'rlh',
  'vb', 'vh', 'vi', 'vw', 'vmin', 'vmax',
  'dvb', 'dvh', 'dvi', 'dvw', 'dvmin', 'dvmax',
  'lvb', 'lvh', 'lvi', 'lvw', 'lvmin', 'lvmax',
  'svb', 'svh', 'svi', 'svw', 'svmin', 'svmax',
  'cqb', 'cqh', 'cqi', 'cqw', 'cqmin', 'cqmax',
  'cm', 'mm', 'q', 'in', 'pc', 'pt', 'px',
  'deg', 'grad', 'rad', 'turn',
  's', 'ms',
  'hz', 'khz',
  'dpi', 'dpcm', 'dppx', 'x',
  'fr'
]);

/**
 * Matches the vendor prefix of a camelCase name as the DOM writes it, starting lowercase (`webkitLineClamp`), or with
 * the uppercase letter of `Webkit`, `Moz`, which the conversion already turns into a leading hyphen.
 */
const CAMEL_CASE_VENDOR_PREFIX = /^(?:webkit|moz|ms)[A-Z]/;

/**
 * Converts the name of a style property to the one CSS uses: a property written in camelCase becomes kebab-case
 * (`fontSize` → `font-size`), its vendor prefix starting with a hyphen however it is written (`WebkitTransform`,
 * `webkitLineClamp` → `-webkit-transform`, `-webkit-line-clamp`), `cssFloat` → `float`; a name in kebab-case
 * (`-webkit-line-clamp`) and a custom property (`--accent`) stay as written, the latter since its name is
 * case-sensitive.
 *
 * @param name - The name of the property.
 * @returns The name in CSS.
 */
export function toCssPropertyName(name: string): string {
  if (name.startsWith('--')) {
    return name;
  }

  if (name === 'cssFloat') {
    return 'float';
  }

  const kebabCase = name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
  return CAMEL_CASE_VENDOR_PREFIX.test(name) ? `-${kebabCase}` : kebabCase;
}

/**
 * Splits the text of a `class` attribute into its classes, separated by ASCII whitespace, each once.
 *
 * @param text - The text of the attribute.
 * @returns The classes, in order, `undefined` when there are none.
 */
export function splitClasses(text: string): string[] | undefined {
  const tokens = text.split(/[\t\n\f\r ]+/);
  let classes: string[] | undefined;
  // Past a few classes they are looked up in a set: a text from a user could hold thousands
  let seen: Set<string> | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || (seen ? seen.has(token) : classes?.includes(token))) {
      continue;
    }

    if (!classes) {
      classes = [token];
    } else {
      classes.push(token);
      if (seen) {
        seen.add(token);
      } else if (classes.length > LINEAR_LOOKUP_LIMIT) {
        seen = new Set(classes);
      }
    }
  }

  return classes;
}

/**
 * Gives the inline style of an element, HTML, SVG or MathML, which all have the one of an `HTMLElement`: a `<form>` gives
 * in place of its `style` its field of that name or `id`, and the style is then read from the class of the elements.
 *
 * @param element - The element.
 * @returns Its inline style.
 */
export function inlineStyleOf(element: Element): CSSStyleDeclaration {
  const { style } = element as HTMLElement;
  return 'setProperty' in style ? style : Reflect.get(HTMLElement.prototype, 'style', element) as CSSStyleDeclaration;
}

/**
 * The number of items up to which a list is searched one item after the other for a duplicate (see
 * {@link splitClasses}, {@link parseStyleDeclarations}), past which a set or a map holds them: a text bound from the
 * values of a user may hold thousands, and searching the list for each one would take a time quadratic in their number.
 */
export const LINEAR_LOOKUP_LIMIT = 16;

/**
 * Parses the text of a `style` attribute into its declarations, as a flat list of names and values
 * (`['display', 'flex', 'gap', '4px']`), each property once, as the browser keeps it: its last declaration with
 * `!important` if any, else its last one, at its place (see {@link readStyleDeclarations}, which keeps them all).
 *
 * N.B. A list keeping one value per property cannot keep a fallback (`height: 100vh; height: 100dvh`), which the
 * browser resolves only reading the whole text: a style merged key by key keeps the last one.
 *
 * @param text - The text of the attribute.
 * @returns The names and the values, `undefined` when there are none.
 */
export function parseStyleDeclarations(text: string): string[] | undefined {
  const { declarations } = scanStyleDeclarations(text);
  return declarations && keepLastDeclarations(declarations);
}

/**
 * Reads the text of a `style` attribute into its declarations, as a flat list of names and values in the order they are
 * written, a property declared twice included. The text is read as the tokenizer of CSS reads it:
 * - the declarations are separated by `;` and the name from the value by the first `:`, both outside the blocks (`()`,
 *   `[]`, `{}`, a function), the strings and the URLs without quotes, so that `url(a;b)`, `var(--x, a)`, `"a;b"` and
 *   `{ a: b; c: d }` stay whole; a `}` ends nothing;
 * - a comment is dropped from the name and the value, standing for a space, and so is the rest of the text after a
 *   comment left open;
 * - a string ends at its quote, or at a line break it does not escape, and a URL without quotes (`url(`, its name read
 *   with its escapes) at its first `)` it does not escape, its quotes and parentheses included;
 * - a block, a string or a URL left open is closed by the end of the text;
 * - a declaration holding what makes the browser drop it whatever the property, a string ended by a line break, a bad
 *   URL (holding a quote, a `(`, a white space or a character that cannot be printed: see {@link findCssUrlEnd}) or
 *   a `)`, `]` or `}` closing no block, is left out, and so is one without name or value.
 * The name of a property that is not custom is lowercased, as CSS compares them, its escapes decoded, and a value keeps
 * `!important`, normalized to ` !important`.
 *
 * @param text - The text of the attribute.
 * @returns The names and the values, `undefined` when there are none.
 */
export function readStyleDeclarations(text: string): string[] | undefined {
  return scanStyleDeclarations(text).declarations;
}

/**
 * Reads a value of a style property as it is given to `setProperty`, written into a `style` attribute (`name: value`)
 * among other declarations, or into the block of a rule of a stylesheet: the value read back (see
 * {@link readStyleDeclarations}), without its comments.
 *
 * N.B. In a rule, a value holding a brace outside its strings is left out: since CSS nests rules, the browser reads a
 * declaration holding a `{}` block besides other values (`a: hover { color: red }`) as a rule styling other elements
 * (`a:hover`), which the attribute cannot. So is a URL without quotes holding a `{`, a `[` or a `/*`, which a browser
 * reading the name before its `url(` otherwise (see {@link NON_ASCII_NAME_CHARACTER}) reads as a function holding a
 * block or a comment, taking in the rules after it. Do not let such a value into a rule.
 *
 * @param name - The name of the property, as {@link readStyleDeclarations} gives it.
 * @param value - The value.
 * @param rule - Whether the value is written into the block of a rule.
 * @returns The value read back, `undefined` when it would not stay that one declaration: a `;` ends it, a comment, a
 *   block, a string or a URL it leaves open, or a backslash it ends with, would take in the declarations after it, the
 *   browser would drop it, or, in a rule, it holds a brace (see {@link RULE_BRACE}).
 */
export function readStyleValue(name: string, value: string, rule = false): string | undefined {
  const { declarations, count, closed } = scanStyleDeclarations(`${name}: ${value}`);
  return closed && count === 1 && declarations?.length === 2 && declarations[0] === name && !endsWithBackslash(declarations[1]) && !(rule && RULE_BRACE.test(value)) ? declarations[1] : undefined;
}

/**
 * A brace, which a value written into the block of a rule may not hold anywhere, in a string or a URL either (see
 * {@link readStyleValue}).
 *
 * N.B. Deliberate: a `}` is the only character ending a rule, so a value holding none can end none, whatever a browser
 * reads it as. Browsers have read the same text as a URL or a function (`×url(`, `\0url(`, or `U+1url(` where the
 * tokenizer still reads ranges of Unicode), and a string ended for one is not for the other. Do not check the braces
 * outside the strings alone.
 */
const RULE_BRACE = /[{}]/;

/**
 * Tells whether a value ends with a backslash escaping nothing yet, which would escape the `;` written after it: one
 * the text ends with, or one the white space after it was trimmed from (`a\ `).
 *
 * @param value - The value.
 * @returns `true` when it ends with an odd number of backslashes.
 */
function endsWithBackslash(value: string): boolean {
  let count = 0;
  while (value[value.length - 1 - count] === '\\') {
    count++;
  }

  return count % 2 === 1;
}

/**
 * What {@link scanStyleDeclarations} reads of the text of a `style` attribute.
 */
type StyleDeclarationsScan = {
  /**
   * The names and the values of the declarations kept, in the order they are written.
   */
  readonly declarations: string[] | undefined;
  /**
   * The number of the declarations the `;` separate, the empty ones and the ones left out included.
   */
  readonly count: number;
  /**
   * Whether the text ends with no comment, block, string or URL left open.
   */
  readonly closed: boolean;
};

/**
 * Reads the declarations of the text of a `style` attribute (see {@link readStyleDeclarations}), in a time linear in
 * its length: a text bound to a style may come from a user.
 *
 * @param text - The text of the attribute.
 * @returns What it holds.
 */
function scanStyleDeclarations(text: string): StyleDeclarationsScan {
  let declarations: string[] | undefined;
  let count = 0;
  let closed = true;
  // The text of the declaration read up to `segment`, its comments standing for spaces
  let written = '';
  let segment = 0;
  // The name of the declaration, as written, once its `:` is read
  let name: string | undefined;
  let invalid = false;
  // The closing characters of the blocks open, the last one last
  const closing = new Array<string>();
  let quote = '';
  // The name written right before the character, its escapes decoded, which makes a `(` open a URL when it is `url`:
  // past three characters it can no longer be, and is no longer read
  let ident = '';
  // Whether that name follows a character outside ASCII which older browsers still take in a name, so read it with the
  // name as a function (see NON_ASCII_NAME_CHARACTER)
  let afterAmbiguous = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (quote && char !== undefined) {
      if (char === '\\') {
        // An escape, of a line break too, which goes on with the string; at the end of the text it escapes nothing
        if (i + 1 < text.length) {
          i += text[i + 1] === '\r' && text[i + 2] === '\n' ? 2 : 1;
        }
      } else if (char === quote) {
        quote = '';
      } else if (isCssLineBreak(char)) {
        // A bad string: the line break is a white space of the declaration
        quote = '';
        invalid = true;
      }

      continue;
    }

    if (char === '\\' && !endsCssLine(text[i + 1])) {
      const end = findCssEscapeEnd(text, i + 1);
      if (ident.length < 4) {
        ident = `${ident}${decodeCssEscape(text.slice(i + 1, end))}`;
      }

      i = end - 1;
      continue;
    }

    if (char !== undefined && isCssNameCharacter(char)) {
      if (ident.length < 4) {
        ident = `${ident}${char}`;
      }

      continue;
    }

    if (char === '<' && text.startsWith('!--', i + 1)) {
      // A token of its own, taking in the `--` which would otherwise start a name: `<!--url(` opens a URL
      ident = '';
      afterAmbiguous = false;
      i += 3;
      continue;
    }

    if (char === '(' && ident.toLowerCase() === 'url' && !opensQuotedCssUrl(text, i + 1)) {
      let end = findCssUrlEnd(text, i + 1);
      if (end === -1) {
        invalid = true;
        end = skipBadCssUrl(text, i + 1);
      } else if (afterAmbiguous && URL_NESTING.test(text.slice(i + 1, end))) {
        // Read as a function, it would hold a block or a comment taking in what follows: the readings differ, the
        // declaration is left out
        invalid = true;
      }

      ident = '';
      if (end === text.length) {
        // Left open: the end of the text closes it, and the next character read is the end
        closed = false;
        i = end - 1;
      } else {
        i = end;
      }

      continue;
    }

    // `#` and `@` start a hash or an at-keyword taking in the name that follows: `#url(` and `@url(` open no URL
    ident = char === '#' || char === '@' ? char : '';
    afterAmbiguous = char !== undefined && char >= '\x80';
    switch (char) {
      case '"':
      case '\'':
        quote = char;
        break;

      case '/':
        if (text[i + 1] === '*') {
          const end = text.indexOf('*/', i + 2);
          written = `${written}${text.slice(segment, i)} `;
          if (end === -1) {
            // Left open, it takes in the rest of the text
            closed = false;
            segment = text.length;
          } else {
            segment = end + 2;
          }

          i = segment - 1;
        }
        break;

      case '(':
        closing.push(')');
        break;

      case '[':
        closing.push(']');
        break;

      case '{':
        closing.push('}');
        break;

      case ')':
      case ']':
      case '}':
        if (closing[closing.length - 1] === char) {
          closing.pop();
        } else {
          invalid = true;
        }
        break;

      case ':':
        if (!closing.length && name === undefined) {
          name = `${written}${text.slice(segment, i)}`;
          written = '';
          segment = i + 1;
        }
        break;

      case ';':
      case undefined:
        if (!closing.length || char === undefined) {
          count++;
          if (name !== undefined && !invalid) {
            declarations = addDeclaration(declarations, name, `${written}${text.slice(segment, i)}`);
          }

          written = '';
          segment = i + 1;
          name = undefined;
          invalid = false;
        }
        break;
    }
  }

  return { declarations, count, closed: closed && !quote && !closing.length };
}
/**
 * Adds a declaration of the text of a `style` attribute to the list (see {@link readStyleDeclarations}).
 *
 * @param declarations - The declarations found so far.
 * @param writtenName - The name, as written, its comments standing for spaces.
 * @param writtenValue - The value, as written, its comments standing for spaces.
 * @returns The declarations.
 */
function addDeclaration(declarations: string[] | undefined, writtenName: string, writtenValue: string): string[] | undefined {
  const trimmedName = trimCss(writtenName);
  const trimmed = trimCss(writtenValue);
  const important = findImportant(trimmed);
  const value = important === -1 ? trimmed : `${trimmed.slice(0, important)} !important`;
  const written = trimmedName.includes('\\') ? decodeCssEscapes(trimmedName) : trimmedName;
  const custom = written.startsWith('--');
  // A custom property may be empty, a property of CSS not
  if (!trimmedName || (!custom && (!value || value === ' !important'))) {
    return declarations;
  }

  const name = custom ? written : written.toLowerCase();
  if (!declarations) {
    return [name, value];
  }

  declarations.push(name, value);
  return declarations;
}

/**
 * Keeps of the declarations of a property declared more than once the one the browser applies, at its place: the last
 * one with `!important` if any, else the last one. In a time linear in their number: the names are looked up at the
 * even indexes only, since a value can be written as a name (`will-change: transform`).
 *
 * @param declarations - The names and the values, in the order they are written, a value with `!important` ending with
 *   ` !important` (see {@link addDeclaration}).
 * @returns The declarations, each property once.
 */
function keepLastDeclarations(declarations: string[]): string[] {
  let winners: Map<string, number> | undefined;
  if (declarations.length > LINEAR_LOOKUP_LIMIT * 2) {
    winners = new Map<string, number>();
    for (let i = 0; i < declarations.length; i += 2) {
      const winner = winners.get(declarations[i]);
      if (winner === undefined || isImportant(declarations, i) || !isImportant(declarations, winner)) {
        winners.set(declarations[i], i);
      }
    }
  }

  let kept: string[] | undefined;
  for (let i = 0; i < declarations.length; i += 2) {
    if (winners ? winners.get(declarations[i]) === i : isApplied(declarations, i)) {
      kept?.push(declarations[i], declarations[i + 1]);
    } else {
      kept ??= declarations.slice(0, i);
    }
  }

  return kept ?? declarations;
}

/**
 * Tells whether the browser applies a declaration of a short list (see {@link keepLastDeclarations}): none of the
 * other declarations of its property comes after it with the same priority or a higher one, nor before it with a
 * higher one.
 *
 * @param declarations - The names and the values.
 * @param index - The index of the name of the declaration.
 * @returns `true` when it is the one applied.
 */
function isApplied(declarations: string[], index: number): boolean {
  const name = declarations[index];
  const important = isImportant(declarations, index);
  for (let j = 0; j < declarations.length; j += 2) {
    if (j !== index && declarations[j] === name && (j > index ? isImportant(declarations, j) || !important : isImportant(declarations, j) && !important)) {
      return false;
    }
  }

  return true;
}

/**
 * Tells whether a declaration of the list is declared with `!important`.
 *
 * @param declarations - The names and the values, a value with `!important` ending with ` !important`.
 * @param index - The index of the name of the declaration.
 * @returns `true` for a declaration with `!important`.
 */
function isImportant(declarations: string[], index: number): boolean {
  return declarations[index + 1].endsWith(' !important');
}

/**
 * Gives the priority a value of a style property is written with: `'important'` for a value ending with `!important`.
 *
 * @param value - The value, as {@link parseStyleDeclarations} gives it, or as a binding computes it.
 * @returns The priority, empty when there is none.
 */
export function stylePriority(value: string): string {
  return findImportant(value) === -1 ? '' : 'important';
}

/**
 * Gives a value of a style property without the `!important` it may end with (see {@link stylePriority}).
 *
 * @param value - The value, as {@link parseStyleDeclarations} gives it, or as a binding computes it.
 * @returns The value without priority.
 */
export function styleValue(value: string): string {
  const important = findImportant(value);
  return important === -1 ? value : value.slice(0, important);
}

/**
 * Finds the priority a value of a style property ends with: `!important`, matched case-insensitively and with its
 * escapes decoded (`!\69 mportant`), with the white spaces of CSS around the `!` and after it; an escaped `!` is none.
 *
 * N.B. It scans the value from its last `!`, in linear time: the regular expression `/\s*!\s*important\s*$/i` it replaces
 * tried the whitespace from every offset, quadratic in a long run of spaces, and a value bound to a style may come from a
 * user (40,000 spaces took 1.7 s). Do not match it with an unanchored regular expression.
 *
 * @param value - The value.
 * @returns The offset of the whitespace before the `!`, `-1` when the value does not end with the priority.
 */
function findImportant(value: string): number {
  const bang = value.lastIndexOf('!');
  if (bang === -1 || endsWithBackslash(value.slice(0, bang))) {
    return -1;
  }

  const priority = trimCss(value.slice(bang + 1));
  return (priority.includes('\\') ? decodeCssEscapes(priority) : priority).toLowerCase() === 'important' ? trimCssEnd(value.slice(0, bang)).length : -1;
}

/**
 * What a URL without quotes holds that a function would read as a block or a comment: a browser taking in a name the
 * character before `url` reads a function (see {@link NON_ASCII_NAME_CHARACTER}).
 */
const URL_NESTING = /[{[]|\/\*/;

/**
 * A hexadecimal digit, of an escape of CSS.
 */
const HEX_DIGIT = /^[0-9a-f]$/i;

/**
 * The character an escape of CSS writing the code of no character stands for: U+FFFD.
 */
const REPLACEMENT_CHARACTER = '\uFFFD';

/**
 * A character of ASCII that can be part of a name of CSS: a letter, a digit, `-` or `_`.
 */
const NAME_CHARACTER = /^[\w-]$/;

/**
 * A code unit outside ASCII that can be part of a name of CSS: a non-ASCII ident code point of CSS Syntax, a surrogate
 * standing for a code point past U+FFFF, all of which are.
 *
 * N.B. Deliberate: CSS Syntax took any character outside ASCII before, and browsers still do (Chromium did in 2026).
 * `×url(` is then a function for one, a delimiter followed by a URL for the other: the name ends there, and a URL after
 * such a character is kept only when both readings stay in the declaration, without a `{`, a `[` or a `/*` a function
 * would read as a block or a comment (see {@link URL_NESTING}; a URL without quotes ends at the `)` a function would end
 * at). Do not take every character outside ASCII again.
 */
const NON_ASCII_NAME_CHARACTER = /^(?:‌|‍|[·À-ÖØ-öø-ͽͿ-῿‿⁀⁰-↏Ⰰ-⿯、-\uDFFF豈-﷏ﷰ-�])$/;

/**
 * Tells whether a character is a white space of CSS: a space, a tab, a line feed, a carriage return or a form feed.
 *
 * @param char - The character, `undefined` past the end of the text.
 * @returns `true` for a white space.
 */
function isCssWhitespace(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || isCssLineBreak(char);
}

/**
 * Removes the white spaces of CSS around a text (see {@link isCssWhitespace}), and no other: unlike `trim`, which also
 * removes a no-break space or a byte order mark, characters CSS reads as part of a name or a value.
 *
 * @param text - The text.
 * @returns The text without its white spaces of CSS around it.
 */
function trimCss(text: string): string {
  let start = 0;
  while (isCssWhitespace(text[start])) {
    start++;
  }

  return trimCssEnd(text.slice(start));
}

/**
 * Removes the white spaces of CSS ending a text (see {@link trimCss}).
 *
 * @param text - The text.
 * @returns The text without its white spaces of CSS at the end.
 */
function trimCssEnd(text: string): string {
  let end = text.length;
  while (isCssWhitespace(text[end - 1])) {
    end--;
  }

  return text.slice(0, end);
}

/**
 * Tells whether a character is a line break of CSS: a line feed, a carriage return or a form feed.
 *
 * @param char - The character, `undefined` past the end of the text.
 * @returns `true` for a line break.
 */
function isCssLineBreak(char: string | undefined): boolean {
  return char === '\n' || char === '\r' || char === '\f';
}

/**
 * Tells whether a character ends a line in CSS, which neither an escape nor a string may hold: the end of the text, a
 * line feed, a carriage return or a form feed.
 *
 * @param char - The character, `undefined` past the end of the text.
 * @returns `true` when it ends a line.
 */
function endsCssLine(char: string | undefined): boolean {
  return char === undefined || isCssLineBreak(char);
}

/**
 * Finds the end of an escape of CSS, after its backslash: up to six hexadecimal digits with the white space following
 * them, a carriage return and a line feed counting as one, or a single character.
 *
 * @param text - The text.
 * @param start - The position after the backslash, of a character ending no line.
 * @returns The position after the escape.
 */
function findCssEscapeEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && end - start < 6 && HEX_DIGIT.test(text[end])) {
    end++;
  }

  if (end === start) {
    return start + 1;
  }

  if (text[end] === '\r' && text[end + 1] === '\n') {
    return end + 2;
  }

  return isCssWhitespace(text[end]) ? end + 1 : end;
}

/**
 * Decodes an escape of CSS (see {@link findCssEscapeEnd}), as the tokenizer does: the character of the code its
 * hexadecimal digits write, U+FFFD for a code no character has, or the character escaped.
 *
 * @param escape - The escape, without its backslash.
 * @returns The character.
 */
function decodeCssEscape(escape: string): string {
  if (!HEX_DIGIT.test(escape[0])) {
    return escape;
  }

  const code = parseInt(escape, 16);
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? REPLACEMENT_CHARACTER : String.fromCodePoint(code);
}

/**
 * Decodes the escapes of a name of CSS (see {@link decodeCssEscape}); a backslash before a line break escapes nothing.
 *
 * @param text - The name.
 * @returns The name decoded.
 */
function decodeCssEscapes(text: string): string {
  let decoded = '';
  let start = 0;
  for (let i = text.indexOf('\\'); i !== -1; i = text.indexOf('\\', i)) {
    if (endsCssLine(text[i + 1])) {
      i++;
      continue;
    }

    const end = findCssEscapeEnd(text, i + 1);
    decoded = `${decoded}${text.slice(start, i)}${decodeCssEscape(text.slice(i + 1, end))}`;
    start = end;
    i = end;
  }

  return `${decoded}${text.slice(start)}`;
}

/**
 * Tells whether a character can be part of a name of CSS: a letter, a digit, `-`, `_`, a NUL, which CSS reads as
 * U+FFFD, or a character outside of ASCII CSS Syntax counts as such (see {@link NON_ASCII_NAME_CHARACTER}).
 *
 * @param char - The character, a code unit.
 * @returns `true` for a character of a name.
 */
function isCssNameCharacter(char: string): boolean {
  return NAME_CHARACTER.test(char) || char === '\0' || NON_ASCII_NAME_CHARACTER.test(char);
}

/**
 * Tells whether the URL `url(` opens holds its address between quotes, the first character after its white spaces
 * being one: CSS reads it as a function holding a string.
 *
 * @param text - The text.
 * @param start - The position after the `(`.
 * @returns `true` for a URL between quotes.
 */
function opensQuotedCssUrl(text: string, start: number): boolean {
  let i = start;
  while (isCssWhitespace(text[i])) {
    i++;
  }

  return text[i] === '"' || text[i] === '\'';
}

/**
 * Finds the `)` ending a URL without quotes, as the tokenizer of CSS reads it: its address up to the white spaces before
 * the `)`, if any. A quote, a `(`, a character that cannot be printed, an escape ending a line or a white space before
 * other characters make it a bad URL, which CSS ends at its next `)` whatever it is in, a string included (see
 * {@link skipBadCssUrl}).
 *
 * @param text - The text.
 * @param start - The position after the `(`.
 * @returns The position of the `)`, the length of the text for a URL left open, `-1` for a bad URL.
 */
function findCssUrlEnd(text: string, start: number): number {
  let i = start;
  while (isCssWhitespace(text[i])) {
    i++;
  }

  for (; i < text.length; i++) {
    const char = text[i];
    switch (char) {
      case ')':
        return i;

      case '"':
      case '\'':
      case '(':
        return -1;

      case '\\':
        if (endsCssLine(text[i + 1])) {
          return text[i + 1] === undefined ? text.length : -1;
        }

        // The whole escape, the white space ending a hexadecimal one included (`caf\e9 .png`)
        i = findCssEscapeEnd(text, i + 1) - 1;
        break;

      default:
        if (isNonPrintable(char.charCodeAt(0))) {
          return -1;
        }

        if (isCssWhitespace(char)) {
          while (isCssWhitespace(text[i])) {
            i++;
          }

          return text[i] === ')' || i === text.length ? i : -1;
        }
    }
  }

  return text.length;
}

/**
 * Finds the end of a bad URL (see {@link findCssUrlEnd}), as the tokenizer of CSS reads what is left of it: its first
 * `)` it does not escape.
 *
 * @param text - The text.
 * @param start - The position after the `(`.
 * @returns The position of the `)`, the length of the text when it has none.
 */
function skipBadCssUrl(text: string, start: number): number {
  for (let i = start; i < text.length; i++) {
    if (text[i] === ')') {
      return i;
    }

    if (text[i] === '\\' && !endsCssLine(text[i + 1])) {
      i++;
    }
  }

  return text.length;
}

/**
 * Tells whether a character cannot be printed, which makes a URL without quotes holding it a bad URL: a control but the
 * white spaces (U+0001 to U+0008, U+000B, U+000E to U+001F), or DELETE. Not a NUL, which CSS reads as U+FFFD.
 *
 * @param code - The code of the character.
 * @returns `true` for a character that cannot be printed.
 */
function isNonPrintable(code: number): boolean {
  return (code >= 0x01 && code <= 0x08) || code === 0x0b || (code >= 0x0e && code <= 0x1f) || code === 0x7f;
}
