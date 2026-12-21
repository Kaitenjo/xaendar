import { IDENTIFIER_PART } from '../../../lexer/utils/chars/chars.utils';
import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';
import type { LineMapping } from '../../types/line-mapping.type';
import type { Line } from '../../types/line.type';
import { plain } from '../line-builder/line-builder.utils';

/**
 * The text an `import()` type starts with, looked for in a line before reading it.
 */
const IMPORT_START = 'import(';

/**
 * An `import()` type, e.g. `import('/src/list.xd.component')`, matched where a line holds `import(` in code, whose module
 * is the first group: the string literal `toStringLiteral` writes, quotes included, its escapes included
 * (`'/home/o\'brien/card'`).
 *
 * N.B. An `import` going on with a name (`root.reimport('./data')`, `my_import`, `\u{72}import`, whose escape ends with
 * `}`) is the name of a member a line copies from an expression of the template, as one following a `.` (see
 * {@link hoistLine}): hoisted, the shim imported a module that may not exist, and read a member named otherwise. One
 * after a keyword (`typeof import('/src/a').a`, `readonly import(…)`) is a type.
 */
const IMPORT_TYPE = new RegExp(`(?<!${IDENTIFIER_PART}|\\})import\\(('(?:[^'\\\\]|\\\\.)+')\\)`, 'uy');

/**
 * A white space of JavaScript, a line terminator included: what may separate the `.` of a member from its name.
 */
const WHITE_SPACE = /\s/;

/**
 * The prefix of the namespaces the modules referenced by the `import()` types are imported as.
 */
const MODULE_ALIAS = '__module';

/**
 * Replaces the `import()` types of the type-check lines (the types of the properties and events of the components and
 * directives are written through them, see `getAccessorOwnerType`) with namespaces imported once, in lines written
 * before the others: `import('/src/list.xd.component').List` becomes `__module0.List`, after
 * `import type * as __module0 from '/src/list.xd.component';`.
 *
 * The mappings of the lines are moved with the text they map: the columns following a replaced `import()` type are
 * shifted by the difference of its length, and a mapping spanning it is shortened or lengthened by it.
 *
 * @param lines - The type-check lines.
 * @returns The lines importing the modules, followed by the type-check lines referencing them, `lines` when they
 *   reference no module.
 */
export function hoistImportTypes(lines: Line[]): Line[] {
  const aliases = new Map<string, string>();
  const hoisted = lines.map(currentLine => hoistLine(currentLine, aliases));
  if (!aliases.size) {
    return lines;
  }

  const imports = new Array<Line>();
  for (const [specifier, alias] of aliases) {
    imports.push(plain(`import type * as ${alias} from ${specifier};`));
  }

  return imports.concat(hoisted);
}

/**
 * Replaces the `import()` types of a line with the namespaces their modules are imported as.
 *
 * N.B. The line is read with the scanner of the expressions up to each `import(`: a line copies the expressions of the
 * template, and the text `import('./nope')` written in a string, a template literal or a comment of one
 * (`{ "import('./nope')" }`, `` { `${'`'}import('./nope')` } ``) is no type, while hoisted it made the shim import a
 * module that may not exist, and replaced the text it was part of. The line is read as an expression: a `<` of a
 * comparison opens no group, which a `>` in a substitution read as types closed, the text of the template literal then
 * read as code. An `import(` following a `.`, white spaces and comments aside (`root.loader.import('./data')`,
 * `root.loader?.import(…)`), is the name of a member, but after the `...` of a spread (`[...import('/src/a').Items]`,
 * which `qualifyType` writes for the rest element of a tuple): the `.` is the last character of code the scanner read,
 * never one of the text of a comment (`// e.g.`), which a type may follow.
 *
 * @param currentLine - The line.
 * @param aliases - The namespace of each module, filled with the modules met for the first time.
 * @returns The line referencing the namespaces, with its mappings moved accordingly, `currentLine` when it holds no `import()` type.
 */
function hoistLine(currentLine: Line, aliases: Map<string, string>): Line {
  const { text } = currentLine;
  const shifts = new Array<{ end: number, delta: number }>();
  const scanner = new ExpressionScanner();
  let hoisted = '';
  let copied = 0;
  let read = 0;
  // The index of the last character of code read, white spaces and comments aside, and of the one read before it
  let last = -1;
  let beforeLast = -1;
  for (let start = text.indexOf(IMPORT_START); start !== -1; start = text.indexOf(IMPORT_START, start + 1)) {
    // Read up to the `import(`: in a string, the text of a template literal or a comment, it is text
    for (; read < start; read++) {
      const inCode = scanner.isCode;
      scanner.read(text, read);
      if (scanner.isComment) {
        // The `/` opening the comment, read as code before the character following it, is part of it
        if (inCode) {
          last = beforeLast;
        }
      } else if (inCode && !WHITE_SPACE.test(text[read])) {
        beforeLast = last;
        last = read;
      }
    }

    const member = text[last] === '.' && text[last - 1] !== '.';
    IMPORT_TYPE.lastIndex = start;
    const match = scanner.isCode && !member ? IMPORT_TYPE.exec(text) : null;
    if (match) {
      const [{ length }, specifier] = match;
      let alias = aliases.get(specifier);
      if (!alias) {
        alias = `${MODULE_ALIAS}${aliases.size}`;
        aliases.set(specifier, alias);
      }

      hoisted = `${hoisted}${text.slice(copied, start)}${alias}`;
      copied = start + length;
      shifts.push({ end: copied, delta: alias.length - length });
    }
  }

  if (!shifts.length) {
    return currentLine;
  }

  const hoistedLine: Line = { text: `${hoisted}${text.slice(copied)}` };
  if (currentLine.mappings) {
    hoistedLine.mappings = currentLine.mappings.map(({ columnStart, columnEnd, original }): LineMapping => ({ columnStart: shiftColumn(shifts, columnStart), columnEnd: shiftColumn(shifts, columnEnd), original }));
  }

  return hoistedLine;
}

/**
 * Moves a column of a line by the change of length of the replacements ending before it.
 *
 * @param shifts - Where each replacement ends, and how much longer it made the line.
 * @param column - The column.
 * @returns The column in the line with the replacements.
 */
function shiftColumn(shifts: ReadonlyArray<{ end: number, delta: number }>, column: number): number {
  return shifts.reduce((shifted, { end, delta }) => (end <= column ? shifted + delta : shifted), column);
}
