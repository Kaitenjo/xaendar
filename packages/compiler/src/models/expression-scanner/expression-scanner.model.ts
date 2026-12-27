import { AMPERSAND, BACKSLASH, CARET, COLON, COMMA, CR, DOLLAR, DOUBLE_QUOTE, EQUAL_THEN, EXCLAMATION, FF, GRAVE_ACCENT, GREATER_THEN, LEFT_BRACE, LEFT_BRACKET, LESS_THAN, LF, LPAREN, MINUS, NINE, PERCENTAGE, PERIOD, PLUS, QUESTION, RIGHT_BRACKET, SEMICOLON, SINGLE_QUOTE, SLASH, SPACE, STAR, TAB, TILDE, VERTICAL_BAR, VERTICAL_TAB, ZERO } from '../../costants/chars.constant';
import { CLOSERS } from '../../costants/closers.costant';
import { IDENTIFIER_PART, isAsciiWhitespace } from '../../lexer/utils/chars/chars.utils';

/**
 * The line and the paragraph separator, which end a line of code as a line feed and a carriage return do.
 */
const LINE_SEPARATOR = 0x2028;
const PARAGRAPH_SEPARATOR = 0x2029;

/**
 * The characters a regular expression literal is looked for in, after the `/` opening it.
 *
 * N.B. Deliberate, for speed: without a limit, a line holding thousands of `/`, each one hidden to the one before it
 * by a class never closed (`[/[/[/…`), was read up to its end from each of them, a time growing with its square.
 */
const MAX_REGEX_LENGTH = 512;

/**
 * The name of an end tag and the `>` closing it, after the whitespace of HTML, from the character following its `</`.
 */
const END_TAG = /[a-z][^\s<>/(){}[\]'"`=,;]*[ \t\n\f\r]*>/iy;

/**
 * What follows the `/` closing a regular expression literal, from the character after it: its flags and the whitespace
 * after them, then what a value can be followed by (an operator, a separator, a closing character, the `.` of a member)
 * or the end of the text. Not a quote, a name, a number or a `{`, which follow no value, nor the `<` of a tag: they
 * follow a `/` of the text of the template, which a `/` of code written by mistake does not open a literal with
 * (`{/users}">a/b</a>`).
 *
 * N.B. The character looked at after them is no whitespace nor part of a name either: a pattern of JavaScript gives
 * back what a quantifier took, and with fewer flags or less whitespace it would have looked at one of them.
 */
const LITERAL_FOLLOWER = new RegExp(`${IDENTIFIER_PART}*\\s*(?!\\s|${IDENTIFIER_PART}|['"{]|<[a-zA-Z/])`, 'uy');

/**
 * The character opening the group each character closes.
 */
const OPENERS: ReadonlyMap<number, number> = new Map([...CLOSERS].filter(([opener, closer]) => opener !== closer).map(([opener, closer]) => [closer, opener]));

/**
 * Tells whether a character is one of the terminators of a text, without creating a string for it: the scanner asks
 * it for every character.
 *
 * @param char - The code of the character.
 * @param terminators - The characters that can end the text.
 * @returns `true` if the character is a terminator.
 */
function isTerminator(char: number, terminators: string): boolean {
  for (let i = 0; i < terminators.length; i++) {
    if (terminators.charCodeAt(i) === char) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether a character ends a line of code, which a regular expression literal does not go past.
 *
 * @param char - The code of the character.
 * @returns `true` for a line feed, a carriage return, a line separator or a paragraph separator.
 */
function isLineBreak(char: number): boolean {
  return char === LF || char === CR || char === LINE_SEPARATOR || char === PARAGRAPH_SEPARATOR;
}

/**
 * Finds the `/` closing a regular expression literal, as the scanner of TypeScript reads one: the first `/` neither
 * escaped nor in a class (`[…]`), on the line of the `/` opening the literal and before any whitespace of the template
 * (see `isAsciiWhitespace`).
 *
 * N.B. Deliberate: TypeScript reads a space in a literal, but the text of a template separates its words and its
 * attributes with one, and a `/` written by mistake took the next `/` of the text for the end of a literal running over
 * the end of its expression (`{ /users }" href="/docs/intro"`). A literal holding a space only gets a less precise error.
 *
 * @param text - The text.
 * @param start - The index of the character following the `/` opening the literal.
 * @returns The index of the `/` closing the literal, `-1` when whitespace, the line, the text or
 *   {@link MAX_REGEX_LENGTH} ends before one.
 */
function findRegexEnd(text: string, start: number): number {
  const end = Math.min(text.length, start + MAX_REGEX_LENGTH);
  let inClass = false;
  let escaped = false;

  for (let i = start; i < end; i++) {
    const char = text.charCodeAt(i);
    // An escaped line break ends the line too, an escaped space the literal
    if (isLineBreak(char) || isAsciiWhitespace(char)) {
      break;
    }

    if (escaped) {
      escaped = false;
    } else if (char === SLASH && !inClass) {
      return i;
    } else if (char === BACKSLASH) {
      escaped = true;
    } else if (char === LEFT_BRACKET) {
      inClass = true;
    } else if (char === RIGHT_BRACKET) {
      inClass = false;
    }
  }

  return -1;
}

/**
 * Tells whether a `/` is the one of a tag: the one ending a self-closing tag (`/>`), or the one of an end tag
 * (`</name>`). A `/` of code written where a value is expected, which is not valid (`{a+/}</p>`), finds the one of
 * the tag closing its line, not the end of a regular expression literal.
 *
 * @param text - The text.
 * @param index - The index of the `/`.
 * @returns `true` if the `/` is written as the one of a tag.
 */
function isTagSlash(text: string, index: number): boolean {
  if (text.charCodeAt(index + 1) === GREATER_THEN) {
    return true;
  }

  END_TAG.lastIndex = index + 1;
  return text.charCodeAt(index - 1) === LESS_THAN && END_TAG.test(text);
}

/**
 * Tells whether the `/` found by {@link findRegexEnd} closes a regular expression literal: it is not the one of a tag
 * (see {@link isTagSlash}), and what follows it can follow a value (see {@link LITERAL_FOLLOWER}).
 *
 * @param text - The text.
 * @param index - The index of the `/`.
 * @returns `true` if the `/` closes the literal.
 */
function closesLiteral(text: string, index: number): boolean {
  LITERAL_FOLLOWER.lastIndex = index + 1;
  return !isTagSlash(text, index) && LITERAL_FOLLOWER.test(text);
}

/**
 * Tells whether a `?` of code is the one of a conditional operator (`a ? b : c`): not half of a `??`, nor the one of a
 * `?.`, which a digit follows only when the `.` starts a number (`a ?.5 : 1`).
 *
 * @param text - The text.
 * @param index - The index of the `?`.
 * @param previous - The code of the character before it.
 * @returns `true` if a `:` follows what the operator gives first.
 */
function isConditional(text: string, index: number, previous: number): boolean {
  const next = text.charCodeAt(index + 1);
  if (next !== PERIOD) {
    return next !== QUESTION && previous !== QUESTION;
  }

  const following = text.charCodeAt(index + 2);
  return following >= ZERO && following <= NINE;
}

/**
 * Follows an expression, or a type, of the template character by character, telling where it is: in code, in a
 * literal (a string, the text of a template literal, a regular expression) or in a comment, and in which groups
 * (`(…)`, `[…]`, `{…}`, and `<…>` in a type).
 * It is the only reading of the literals and of the groups of the template: the lexer reads the expressions and the
 * types with it, the parser splits them, the formatter and the editor find where they end.
 *
 * - In a literal an escaped character closes nothing, and a template literal reads its substitutions (`${…}`) as groups.
 * - In a comment (`/* … *\/`, `// …` up to the line break) no character closes or ends anything.
 * - A `/` opening no comment divides the value it follows (`a / b`, `(a) / 2`, `a! / 2`). Where the code expects a
 *   value (`test(/}/)`, `!/'/.test(a)`) it opens a regular expression literal, when one is closed on its line, before
 *   any whitespace, by a `/` that is not the one of a tag and is followed by what can follow a value: no expression may
 *   hold one, but the parser can only tell so once the literal is read whole, its quotes and its braces opening and
 *   closing nothing. Any other `/` is read as an operator.
 * - A closing character closes the innermost group it matches and the ones left open in it, as `)` does in `f([a)`; one
 *   matching no open group closes nothing.
 * - The `>` of an arrow (`() => void`) closes nothing.
 */
export class ExpressionScanner {
  /**
   * The groups and the template literals open, by their opening character, the innermost last.
   */
  private readonly _nesting = new Array<number>();
  /**
   * The conditional operators whose `:` is not read yet, each one by the number of groups its `?` is written in, the
   * innermost last. Nothing ends in one (`{ a ? b }` closes its interpolation): they only tell what closes the text.
   */
  private readonly _conditionals = new Array<number>();
  /**
   * The quote of the string the scan is in, `null` outside of a string.
   */
  private _quote: number | null = null;
  /**
   * The comment the scan is in, by the character following its `/`: `*` in a block comment (`/* … *\/`), `/` in a line
   * comment (`// …`), `null` outside of a comment.
   */
  private _comment: number | null = null;
  /**
   * The index of the `/` closing the regular expression literal the scan is in, `-1` outside of one.
   */
  private _regexEnd = -1;
  /**
   * Whether the code read last, whitespace and comments aside, ends a value (a name, a number, a literal, a group):
   * the `/` following one divides it, any other one may open a regular expression literal.
   *
   * N.B. Deliberate: where the characters alone do not tell (after a keyword, `typeof /a/`, or a `>`, a comparison as
   * much as the end of type arguments) the `/` divides. A template that compiles holds no regular expression literal:
   * one read as a division only gets a less precise error, while a division read as a literal would break an
   * expression that is valid.
   */
  private _afterValue = false;
  /**
   * Whether the last character read, in a literal, escapes the next one.
   */
  private _escaped = false;
  /**
   * The last character read, which starts a substitution (`$`) or an arrow (`=`) with the next one: `0` after an
   * escaped character, which starts nothing.
   */
  private _previous = 0;

  /**
   * Whether the scan is in code: outside of the strings, of the text of the template literals, of the regular
   * expression literals and of the comments.
   *
   * @returns `true` in code.
   */
  public get isCode(): boolean {
    return this._quote === null && this._comment === null && this._regexEnd === -1 && this._nesting.at(-1) !== GRAVE_ACCENT;
  }

  /**
   * Whether the scan is in a comment, from the character following its `/` (`/*`, `//`) to the one ending it: the `/`
   * of `*\/`, the line break of a line comment.
   *
   * @returns `true` in a comment.
   */
  public get isComment(): boolean {
    return this._comment !== null;
  }

  /**
   * Whether the scan is in code outside of any group, e.g. where a comma separates two arguments.
   *
   * @returns `true` outside of any literal, comment and group.
   */
  public get isTopLevel(): boolean {
    return this._quote === null && this._comment === null && this._regexEnd === -1 && !this._nesting.length;
  }

  /**
   * What closes the text read so far: the characters closing the groups and the template literals open, the innermost
   * first, e.g. `])` after `f([a`, and the other half of the conditional operators still without their `:`, each one
   * before the group it is written in closes, e.g. ` : undefined)` after `f(a ? b`.
   *
   * @returns The text to write after the one read.
   */
  public get closers(): string {
    let closers = '';
    let conditional = this._conditionals.length - 1;
    for (let depth = this._nesting.length; depth >= 0; depth--) {
      for (; this._conditionals[conditional] === depth; conditional--) {
        closers = `${closers} : undefined`;
      }

      if (depth) {
        closers = `${closers}${String.fromCharCode(CLOSERS.get(this._nesting[depth - 1])!)}`;
      }
    }

    return closers;
  }

  /**
   * @param _types - Whether the text holds types, whose type arguments (`<…>`) are groups.
   */
  constructor(private readonly _types = false) { }

  /**
   * Tells whether a text ends before a character, one of `terminators`, in code: a separator (`,`, `;`) outside of any
   * group, a closing character closing no open group, as the `}` of `{ format(a }`.
   *
   * @param char - The code of the character.
   * @param terminators - The characters that can end the text.
   * @returns `true` if the text ends before the character.
   */
  public endsAt(char: number, terminators: string): boolean {
    if (!this.isCode || !isTerminator(char, terminators)) {
      return false;
    }

    const opener = OPENERS.get(char);
    return opener === undefined ? !this._nesting.length : this._isClosing(char, this._previous) && !this._nesting.includes(opener);
  }

  /**
   * Reads a character of a text, following the text past it. The characters of a text are read in their order, each
   * one with the text it is part of: a regular expression literal is told by the characters following its `/`.
   *
   * @param text - The text.
   * @param index - The index of the character in the text.
   */
  public read(text: string, index: number): void {
    const char = text.charCodeAt(index);
    const previous = this._previous;
    this._previous = this._escaped ? 0 : char;

    if (this._regexEnd !== -1) {
      this._readRegex(index);
    } else if (this._escaped) {
      this._escaped = false;
    } else if (this._comment !== null) {
      this._readComment(char, previous);
    } else if (this._quote !== null) {
      this._escaped = char === BACKSLASH;
      this._quote = char === this._quote ? null : this._quote;
    } else if (this._nesting.at(-1) === GRAVE_ACCENT) {
      this._readTemplateText(char, previous);
    } else {
      this._readCode(text, index, previous);
    }
  }

  /**
   * Reads a text, following it past its end.
   *
   * @param text - The text.
   */
  public readText(text: string): void {
    for (let i = 0; i < text.length; i++) {
      this.read(text, i);
    }
  }

  /**
   * Reads a character of a regular expression literal: the `/` closing it, a value as any other literal.
   *
   * @param index - The index of the character.
   */
  private _readRegex(index: number): void {
    if (index >= this._regexEnd) {
      this._regexEnd = -1;
      this._afterValue = true;
      // The `/` closing the literal opens no comment with the character after it: `/a//2` divides
      this._previous = 0;
    }
  }

  /**
   * Reads a character of a comment: the line break ending a line comment, the `/` of the `*\/` ending a block comment.
   * The character following the end reads no `/` before it: `*\//` does not open a line comment.
   *
   * @param char - The code of the character.
   * @param previous - The code of the character read before it.
   */
  private _readComment(char: number, previous: number): void {
    const ends = this._comment === SLASH ? char === LF || char === CR : char === SLASH && previous === STAR;
    if (ends) {
      this._comment = null;
      this._previous = 0;
    }
  }

  /**
   * Reads a character of the text of a template literal: an escape, the backtick closing the literal, the `{` of a
   * substitution.
   *
   * @param char - The code of the character.
   * @param previous - The code of the character read before it.
   */
  private _readTemplateText(char: number, previous: number): void {
    switch (char) {
      case BACKSLASH:
        this._escaped = true;
        break;

      case GRAVE_ACCENT:
        this._nesting.pop();
        this._afterValue = true;
        break;

      case LEFT_BRACE:
        if (previous === DOLLAR) {
          this._nesting.push(LEFT_BRACE);
          this._afterValue = false;
        }
        break;
    }
  }

  /**
   * Reads a character of code: the start of a literal or of a comment, a character opening or closing a group, the `?`
   * and the `:` of a conditional operator.
   *
   * @param text - The text.
   * @param index - The index of the character in the text.
   * @param previous - The code of the character read before it.
   */
  private _readCode(text: string, index: number, previous: number): void {
    const char = text.charCodeAt(index);
    const afterValue = this._afterValue;
    this._afterValue = this._endsValue(char, previous);

    switch (char) {
      case SINGLE_QUOTE:
      case DOUBLE_QUOTE:
        this._quote = char;
        break;

      case GRAVE_ACCENT:
      case LPAREN:
      case LEFT_BRACKET:
      case LEFT_BRACE:
        this._nesting.push(char);
        break;

      case LESS_THAN:
        if (this._types) {
          this._nesting.push(char);
        }
        break;

      // A `/` or a `*` following a `/` opens a comment: the first `/`, read as code, opened nothing
      case SLASH:
      case STAR:
        if (previous === SLASH) {
          this._comment = char;
          // A comment stands for nothing: what follows it follows what precedes it
          this._afterValue = afterValue;
          // The `*` opening a block comment is not the one of the `*/` closing it, as in `/*/`
          this._previous = 0;
        } else if (char === SLASH) {
          this._readSlash(text, index, afterValue);
        }
        break;

      case QUESTION:
        if (isConditional(text, index, previous)) {
          this._conditionals.push(this._nesting.length);
        }
        break;

      // The `:` of the last conditional operator of the group, or the one of a property (`{ a: b }`)
      case COLON:
        if (this._conditionals.at(-1) === this._nesting.length) {
          this._conditionals.pop();
        }
        break;

      default: {
        const opener = OPENERS.get(char);
        const closed = opener === undefined || !this._isClosing(char, previous) ? -1 : this._nesting.lastIndexOf(opener);
        if (closed !== -1) {
          this._nesting.length = closed;
          // The conditional operators left open in a group end with it
          while (this._conditionals.at(-1)! > closed) {
            this._conditionals.pop();
          }
        }
      }
    }
  }

  /**
   * Reads a `/` of code following no `/`:
   * - the one opening a comment with the character after it leaves what the comment follows as it is;
   * - the one written where a value is expected opens the regular expression literal closed on its line, if any (see
   *   {@link findRegexEnd}, {@link closesLiteral}): the scan is in the literal up to the `/` closing it;
   * - any other one is an operator.
   *
   * @param text - The text.
   * @param index - The index of the `/` in the text.
   * @param afterValue - Whether the code read before the `/` ends a value.
   */
  private _readSlash(text: string, index: number, afterValue: boolean): void {
    const next = text.charCodeAt(index + 1);
    if (next === SLASH || next === STAR) {
      this._afterValue = afterValue;
    } else if (!afterValue) {
      const end = findRegexEnd(text, index + 1);
      if (end !== -1 && closesLiteral(text, end)) {
        this._regexEnd = end;
      }
    }
  }

  /**
   * Tells whether a character of code ends a value, which a `/` after it divides (see `_afterValue`).
   *
   * @param char - The code of the character.
   * @param previous - The code of the character read before it.
   * @returns `true` if a `/` following the character divides, `false` if it may open a regular expression literal.
   */
  private _endsValue(char: number, previous: number): boolean {
    switch (char) {
      // What these follow decides: whitespace stands for nothing, and a `!` and a `.` follow a value (`a!`, `1.`) as
      // they precede one (`!a`, `.5`)
      case SPACE:
      case TAB:
      case LF:
      case VERTICAL_TAB:
      case FF:
      case CR:
      case EXCLAMATION:
      case PERIOD:
        return this._afterValue;

      // A value follows the characters opening a group, the separators and the operators
      case LPAREN:
      case LEFT_BRACKET:
      case LEFT_BRACE:
      case COMMA:
      case SEMICOLON:
      case COLON:
      case QUESTION:
      case EQUAL_THEN:
      case LESS_THAN:
      case SLASH:
      case STAR:
      case PERCENTAGE:
      case AMPERSAND:
      case VERTICAL_BAR:
      case CARET:
      case TILDE:
        return false;

      // `a++` and `a--` are values
      case PLUS:
      case MINUS:
        return previous === char;

      // An arrow is followed by its body, while the `>` of a comparison is not told from the one ending type arguments
      case GREATER_THEN:
        return previous !== EQUAL_THEN;

      // A name, a number, the quote of a string, a character closing a group, and any other character
      default:
        return true;
    }
  }

  /**
   * Tells whether a closing character closes a group where it is: `>` only in a type, out of an arrow.
   *
   * @param char - The code of the closing character.
   * @param previous - The code of the character before it.
   * @returns `true` if the character can close a group.
   */
  private _isClosing(char: number, previous: number): boolean {
    return char !== GREATER_THEN || (this._types && previous !== EQUAL_THEN);
  }
}
